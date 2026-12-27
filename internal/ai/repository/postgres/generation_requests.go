package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

type generationQuerier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func findGeneration(ctx context.Context, db generationQuerier, req ai.GenerationRequest, now time.Time) (ai.GenerationRecord, error) {
	// An explicit key binds to an exact payload. Legacy requests also reuse any
	// previous request with the same actor/fingerprint.
	var out ai.GenerationRecord
	var response []byte
	err := db.QueryRow(ctx, `
        SELECT fingerprint,CASE WHEN status='dispatched' AND created_at<$4::timestamptz-interval '2 minutes' THEN 'uncertain' ELSE status END,CASE WHEN result_expires_at>$4 THEN result END
          FROM ai_generation_requests WHERE actor_id=$1::uuid
          AND (request_key=$2 OR ($5 AND fingerprint=$3))
          ORDER BY (request_key=$2) DESC, created_at DESC, request_key DESC LIMIT 1
    `, req.ActorID, req.Key, req.Fingerprint, now, req.Legacy).Scan(&out.Fingerprint, &out.Status, &response)
	if err != nil {
		return out, mapError(err)
	}
	if len(response) > 0 {
		var result ai.GenerateAssessmentResult
		if err = json.Unmarshal(response, &result); err != nil {
			return out, err
		}
		out.Result = &result
	}
	return out, nil
}

func (r *Repository) FindGeneration(ctx context.Context, req ai.GenerationRequest, now time.Time) (ai.GenerationRecord, error) {
	// A returning actor also prunes expired results even if replay is blocked
	// or the daily budget is exhausted. Tombstones are never deleted here.
	if _, err := r.db.Exec(ctx, `UPDATE ai_generation_requests SET result=NULL WHERE actor_id=$1::uuid AND result IS NOT NULL AND result_expires_at<=$2`, req.ActorID, now); err != nil {
		return ai.GenerationRecord{}, err
	}
	return findGeneration(ctx, r.db, req, now)
}

func (r *Repository) ReserveGeneration(ctx context.Context, req ai.GenerationReservation) (bool, ai.GenerationRecord, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return false, ai.GenerationRecord{}, err
	}
	defer tx.Rollback(ctx)
	empty := ai.GenerationRecord{}
	// Serialize same-key payload binding first, then same-source dispatch.
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "ai-generation-key:"+req.ActorID+":"+req.Key); err != nil {
		return false, empty, err
	}
	// Serialize same-input dispatch across workers and day rollover. No lock
	// is retained during third-party work. Lock order is fingerprint then
	// global/user usage rows.
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "ai-generation:"+req.ActorID+":"+req.Fingerprint); err != nil {
		return false, empty, err
	}
	prior, err := findGeneration(ctx, tx, req.GenerationRequest, req.Day)
	if err == nil {
		return false, prior, nil
	}
	if !errors.Is(err, ai.ErrNotFound) {
		return false, empty, err
	}
	// An uncertain attempt cannot be reopened by changing only the explicit
	// request ID. A known, completed or invalid-response attempt can be
	// explicitly regenerated with a new key.
	var priorStatus string
	err = tx.QueryRow(ctx, `SELECT CASE WHEN status='dispatched' AND created_at<$3::timestamptz-interval '2 minutes' THEN 'uncertain' ELSE status END FROM ai_generation_requests
        WHERE actor_id=$1::uuid AND fingerprint=$2 AND status IN ('dispatched','uncertain')
        LIMIT 1`, req.ActorID, req.Fingerprint, req.Day).Scan(&priorStatus)
	if err == nil {
		return false, ai.GenerationRecord{Fingerprint: req.Fingerprint, Status: priorStatus}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return false, empty, err
	}
	day := req.Day.UTC().Format("2006-01-02")
	for _, scope := range []struct {
		kind, id string
		limit    int
	}{
		{"global", "*", req.GlobalLimit}, {"user", req.ActorID, req.UserLimit}, {"capability", "assessment_generator", 0},
	} {
		// Atomic, conditional reservation in the existing accounting rows.
		// Other requests see the reserved count before dispatch. A denied
		// second limit rolls back the first update in the same transaction.
		tag, e := tx.Exec(ctx, `INSERT INTO ai_usage_daily(day_key,scope_type,scope_id,request_count)
            VALUES($1::date,$2,$3,1)
            ON CONFLICT(day_key,scope_type,scope_id) DO UPDATE
            SET request_count=ai_usage_daily.request_count+1, updated_at=now()
            WHERE $4=0 OR ai_usage_daily.request_count<$4`, day, scope.kind, scope.id, scope.limit)
		if e != nil {
			return false, empty, e
		}
		if tag.RowsAffected() != 1 {
			return false, empty, ai.ErrGenerationBudget
		}
	}
	// Existing interaction log is the sole billing/audit record. No prompt,
	// uploaded bytes, model output or secrets are included in its metadata.
	var interactionID string
	err = tx.QueryRow(ctx, `INSERT INTO ai_interactions(user_id,audience,endpoint,capability,provider,model,status,idempotency_key,retention_until)
        VALUES($1::uuid,'teacher','/ai/generate-assessment','assessment_generator',$2,$3,'pending',$4,$5)
        RETURNING id::text`, req.ActorID, req.Provider, req.Model, "gen:"+req.Key, req.RetentionUntil).Scan(&interactionID)
	if err != nil {
		return false, empty, mapError(err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO ai_generation_requests(actor_id,request_key,fingerprint,interaction_id,day_key,status)
        VALUES($1::uuid,$2,$3,$4::uuid,$5::date,'dispatched')`, req.ActorID, req.Key, req.Fingerprint, interactionID, day)
	if err != nil {
		return false, empty, mapError(err)
	}
	// Keep expired generated response content bounded; never delete the
	// dispatch tombstone which prevents a replay after an ambiguous outcome.
	_, err = tx.Exec(ctx, `WITH expired AS (
        SELECT actor_id,request_key FROM ai_generation_requests
        WHERE result IS NOT NULL AND result_expires_at<=$1 ORDER BY result_expires_at
        LIMIT 50 FOR UPDATE SKIP LOCKED)
        UPDATE ai_generation_requests r SET result=NULL FROM expired e
        WHERE (r.actor_id,r.request_key)=(e.actor_id,e.request_key)`, req.Day)
	if err != nil {
		return false, empty, err
	}
	if err = tx.Commit(ctx); err != nil {
		return false, empty, err
	}
	return true, empty, nil
}

func (r *Repository) FinishGeneration(ctx context.Context, finish ai.GenerationFinish) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var interactionID, day string
	var result any
	var expires any
	if finish.Result != nil {
		encoded, e := json.Marshal(finish.Result)
		if e != nil {
			return e
		}
		result = string(encoded)
		expires = finish.ResponseExpires
	}
	err = tx.QueryRow(ctx, `UPDATE ai_generation_requests SET status=$4,result=$5::jsonb,result_expires_at=$6
        WHERE actor_id=$1::uuid AND request_key=$2 AND fingerprint=$3 AND status='dispatched'
        RETURNING interaction_id::text,day_key::text`, finish.ActorID, finish.Key, finish.Fingerprint, finish.Status, result, expires).Scan(&interactionID, &day)
	if err != nil {
		return mapError(err)
	}
	status, category, errorCount, refund := "success", "", 0, 0
	if finish.Status != "completed" {
		status = "error"
		category = "generation_" + finish.Status
		errorCount = 1
	}
	if finish.Status == "not_dispatched" {
		refund = 1
		errorCount = 0
	}
	u := finish.Usage
	tag, err := tx.Exec(ctx, `UPDATE ai_interactions SET status=$2,error_category=$3,latency_ms=$4,response_length=$5,
        input_tokens=$6,output_tokens=$7,total_tokens=$8,cached_tokens=$9,usage_estimated=$10
        WHERE id=$1::uuid AND status='pending'`, interactionID, status, category, finish.LatencyMS, finish.ResponseLength,
		u.InputTokens, u.OutputTokens, u.TotalTokens, u.CachedTokens, u.Estimated)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return ai.ErrConflict
	}
	// Finalize tokens and failures on the original reservation day. Do not
	// increment request count again, including malformed output/timeout.
	for _, scope := range [][2]string{{"global", "*"}, {"user", finish.ActorID}, {"capability", "assessment_generator"}} {
		tag, err = tx.Exec(ctx, `UPDATE ai_usage_daily SET
          input_tokens=input_tokens+$4,output_tokens=output_tokens+$5,total_tokens=total_tokens+$6,
          cached_tokens=cached_tokens+$7,error_count=error_count+$8,request_count=request_count-$9,updated_at=now()
          WHERE day_key=$1::date AND scope_type=$2 AND scope_id=$3`, day, scope[0], scope[1],
			u.InputTokens, u.OutputTokens, u.TotalTokens, u.CachedTokens, errorCount, refund)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return ai.ErrConflict
		}
	}
	return tx.Commit(ctx)
}
