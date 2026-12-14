package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

func chatRemaining(limit, used int) int {
	if limit-used < 0 {
		return 0
	}
	return limit - used
}

func (r *Repository) schoolForStudentTx(ctx context.Context, tx pgx.Tx, userID string) (string, error) {
	if strings.TrimSpace(userID) == "" {
		return "", nil
	}
	var schoolID string
	err := tx.QueryRow(ctx, `
		SELECT sm.school_id::text
		FROM school_memberships sm
		JOIN schools s ON s.id=sm.school_id AND s.status='active'
		WHERE sm.user_id=$1::uuid AND sm.role='student' AND sm.status='active'
		ORDER BY sm.updated_at DESC, sm.school_id
		LIMIT 1`, userID).Scan(&schoolID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return schoolID, err
}

func ensureDailyRowTx(ctx context.Context, tx pgx.Tx, scopeType, scopeID string) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO ai_usage_daily(day_key,scope_type,scope_id)
		VALUES((now() AT TIME ZONE 'UTC')::date,$1,$2)
		ON CONFLICT(day_key,scope_type,scope_id) DO NOTHING`, scopeType, scopeID)
	return err
}

func lockDailyTx(ctx context.Context, tx pgx.Tx, scopeType, scopeID string) (int, int64, error) {
	if err := ensureDailyRowTx(ctx, tx, scopeType, scopeID); err != nil {
		return 0, 0, err
	}
	var requests int
	var tokens int64
	err := tx.QueryRow(ctx, `
		SELECT request_count,total_tokens FROM ai_usage_daily
		WHERE day_key=(now() AT TIME ZONE 'UTC')::date AND scope_type=$1 AND scope_id=$2
		FOR UPDATE`, scopeType, scopeID).Scan(&requests, &tokens)
	return requests, tokens, err
}

func adjustDailyTx(ctx context.Context, tx pgx.Tx, scopeType, scopeID string, requestDelta int, tokenDelta int64, fallbackDelta, errorDelta int) error {
	_, err := tx.Exec(ctx, `
		UPDATE ai_usage_daily SET
			request_count=GREATEST(0,request_count+$3),
			total_tokens=GREATEST(0,total_tokens+$4),
			fallback_count=GREATEST(0,fallback_count+$5),
			error_count=GREATEST(0,error_count+$6),
			updated_at=now()
		WHERE day_key=(now() AT TIME ZONE 'UTC')::date AND scope_type=$1 AND scope_id=$2`,
		scopeType, scopeID, requestDelta, tokenDelta, fallbackDelta, errorDelta)
	return err
}

func (r *Repository) ReserveChatUsage(ctx context.Context, req ai.ChatUsageReservationRequest) (ai.ChatUsageReservation, error) {
	req.RequestID = strings.TrimSpace(req.RequestID)
	if req.RequestID == "" || len(req.RequestID) > 128 || req.EstimatedTokens < 1 || req.GlobalDailyLimit < 1 || (req.UserID != "" && req.UserDailyLimit < 1) {
		return ai.ChatUsageReservation{}, ai.ErrConflict
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return ai.ChatUsageReservation{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	schoolID, err := r.schoolForStudentTx(ctx, tx, req.UserID)
	if err != nil {
		return ai.ChatUsageReservation{}, mapError(err)
	}
	audience := "guest"
	if req.UserID != "" {
		audience = "student"
	}
	metadata, _ := json.Marshal(map[string]any{"billable": true, "reservedTokens": req.EstimatedTokens})
	var interactionID string
	err = tx.QueryRow(ctx, `
		INSERT INTO ai_interactions(user_id,school_id,audience,endpoint,capability,provider,model,status,metadata,idempotency_key,retention_until)
		VALUES(NULLIF($1,'')::uuid,NULLIF($2,'')::uuid,$3,'/ai/chat','tutor_chat','none','','pending',$4::jsonb,$5,now()+interval '30 days')
		ON CONFLICT (COALESCE(user_id,'00000000-0000-0000-0000-000000000000'::uuid),idempotency_key)
		WHERE idempotency_key <> '' DO NOTHING
		RETURNING id::text`, req.UserID, schoolID, audience, metadata, req.RequestID).Scan(&interactionID)
	if errors.Is(err, pgx.ErrNoRows) {
		// Duplicate: return the original reservation/response, charge nothing.
		var out ai.ChatUsageReservation
		var status, provider string
		var school *string
		err = tx.QueryRow(ctx, `
			SELECT id::text,school_id::text,status,provider,model,response_text,
			       COALESCE((metadata->>'reservedTokens')::int,0),
			       COALESCE(metadata->>'blockedScope','')
			FROM ai_interactions
			WHERE COALESCE(user_id,'00000000-0000-0000-0000-000000000000'::uuid)=COALESCE(NULLIF($1,'')::uuid,'00000000-0000-0000-0000-000000000000'::uuid)
			  AND idempotency_key=$2
			FOR UPDATE`, req.UserID, req.RequestID).Scan(&out.InteractionID, &school, &status, &provider, &out.Model, &out.ResponseText, &out.EstimatedTokens, &out.BlockedScope)
		if err != nil {
			return ai.ChatUsageReservation{}, mapError(err)
		}
		if school != nil {
			out.SchoolID = *school
		}
		out.Allowed = out.BlockedScope == ""
		out.Duplicate = true
		out.Completed = status != string(ai.InteractionPending)
		out.UserID, out.RequestID = req.UserID, req.RequestID
		out.UserDailyLimit, out.GlobalDailyLimit = req.UserDailyLimit, req.GlobalDailyLimit
		out.Provider, out.Status = ai.Provider(provider), ai.InteractionStatus(status)
		if err = r.fillChatRemainingTx(ctx, tx, &out); err != nil {
			return ai.ChatUsageReservation{}, err
		}
		if err = tx.Commit(ctx); err != nil {
			return ai.ChatUsageReservation{}, err
		}
		return out, nil
	}
	if err != nil {
		return ai.ChatUsageReservation{}, mapError(err)
	}

	globalRequests, _, err := lockDailyTx(ctx, tx, "global", "*")
	if err != nil {
		return ai.ChatUsageReservation{}, mapError(err)
	}
	userRequests := 0
	if req.UserID != "" {
		userRequests, _, err = lockDailyTx(ctx, tx, "user", req.UserID)
		if err != nil {
			return ai.ChatUsageReservation{}, mapError(err)
		}
	}
	var schoolLimit, schoolUsed *int64
	if schoolID != "" {
		if _, err = tx.Exec(ctx, `INSERT INTO ai_school_quotas(school_id) VALUES($1::uuid) ON CONFLICT(school_id) DO NOTHING`, schoolID); err != nil {
			return ai.ChatUsageReservation{}, mapError(err)
		}
		var limit, used int64
		if err = tx.QueryRow(ctx, `SELECT token_limit,tokens_used FROM ai_school_quotas WHERE school_id=$1::uuid FOR UPDATE`, schoolID).Scan(&limit, &used); err != nil {
			return ai.ChatUsageReservation{}, mapError(err)
		}
		schoolLimit, schoolUsed = &limit, &used
	}

	blocked := ""
	switch {
	case globalRequests >= req.GlobalDailyLimit:
		blocked = "global"
	case req.UserID != "" && userRequests >= req.UserDailyLimit:
		blocked = "user"
	case schoolLimit != nil && *schoolUsed+int64(req.EstimatedTokens) > *schoolLimit:
		blocked = "school"
	}
	out := ai.ChatUsageReservation{
		Allowed: blocked == "", BlockedScope: blocked, InteractionID: interactionID,
		UserID: req.UserID, SchoolID: schoolID, RequestID: req.RequestID,
		EstimatedTokens: req.EstimatedTokens, UserDailyLimit: req.UserDailyLimit,
		GlobalDailyLimit: req.GlobalDailyLimit, UserRequestsUsed: userRequests,
		UserRequestsRemaining: chatRemaining(req.UserDailyLimit, userRequests),
		SchoolTokenLimit:      schoolLimit, SchoolTokensUsed: schoolUsed,
	}
	if schoolLimit != nil {
		remaining := *schoolLimit - *schoolUsed
		if remaining < 0 {
			remaining = 0
		}
		out.SchoolTokensRemaining = &remaining
	}
	if blocked != "" {
		meta, _ := json.Marshal(map[string]any{"billable": false, "reservedTokens": req.EstimatedTokens, "blockedScope": blocked})
		if _, err = tx.Exec(ctx, `UPDATE ai_interactions SET status='fallback',provider='none',model='trusted-fallback',used_fallback=true,error_category=$2,metadata=$3::jsonb WHERE id=$1::uuid`,
			interactionID, "quota_blocked:"+blocked, meta); err != nil {
			return ai.ChatUsageReservation{}, mapError(err)
		}
		out.Completed = true
		out.Status = ai.InteractionFallback
		out.Provider = ai.ProviderNone
		out.Model = "trusted-fallback"
		if err = tx.Commit(ctx); err != nil {
			return ai.ChatUsageReservation{}, err
		}
		return out, nil
	}

	scopes := [][2]string{{"global", "*"}, {"capability", "tutor_chat"}}
	if req.UserID != "" {
		scopes = append(scopes, [2]string{"user", req.UserID})
	}
	if schoolID != "" {
		scopes = append(scopes, [2]string{"school", schoolID})
	}
	for _, scope := range scopes {
		if err = ensureDailyRowTx(ctx, tx, scope[0], scope[1]); err != nil {
			return ai.ChatUsageReservation{}, mapError(err)
		}
		if err = adjustDailyTx(ctx, tx, scope[0], scope[1], 1, int64(req.EstimatedTokens), 0, 0); err != nil {
			return ai.ChatUsageReservation{}, mapError(err)
		}
	}
	if schoolID != "" {
		if _, err = tx.Exec(ctx, `UPDATE ai_school_quotas SET tokens_used=tokens_used+$2,updated_at=now() WHERE school_id=$1::uuid`, schoolID, req.EstimatedTokens); err != nil {
			return ai.ChatUsageReservation{}, mapError(err)
		}
		used := *schoolUsed + int64(req.EstimatedTokens)
		remaining := *schoolLimit - used
		out.SchoolTokensUsed, out.SchoolTokensRemaining = &used, &remaining
	}
	out.UserRequestsUsed = userRequests + 1
	out.UserRequestsRemaining = chatRemaining(req.UserDailyLimit, out.UserRequestsUsed)
	out.Status = ai.InteractionPending
	if err = tx.Commit(ctx); err != nil {
		return ai.ChatUsageReservation{}, err
	}
	return out, nil
}

func (r *Repository) fillChatRemainingTx(ctx context.Context, tx pgx.Tx, out *ai.ChatUsageReservation) error {
	if out.UserID != "" {
		var used int
		err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT request_count FROM ai_usage_daily WHERE day_key=(now() AT TIME ZONE 'UTC')::date AND scope_type='user' AND scope_id=$1),0)`, out.UserID).Scan(&used)
		if err != nil {
			return mapError(err)
		}
		out.UserRequestsUsed = used
		out.UserRequestsRemaining = chatRemaining(out.UserDailyLimit, used)
	}
	if out.SchoolID != "" {
		var limit, used int64
		err := tx.QueryRow(ctx, `SELECT COALESCE(q.token_limit,75000),COALESCE(q.tokens_used,0) FROM schools s LEFT JOIN ai_school_quotas q ON q.school_id=s.id WHERE s.id=$1::uuid`, out.SchoolID).Scan(&limit, &used)
		if err != nil {
			return mapError(err)
		}
		remaining := limit - used
		if remaining < 0 {
			remaining = 0
		}
		out.SchoolTokenLimit, out.SchoolTokensUsed, out.SchoolTokensRemaining = &limit, &used, &remaining
	}
	return nil
}

func (r *Repository) SettleChatUsage(ctx context.Context, reservation ai.ChatUsageReservation, settlement ai.ChatUsageSettlement) (ai.ChatUsageReservation, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return ai.ChatUsageReservation{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var status, userID, schoolID string
	var reserved int
	err = tx.QueryRow(ctx, `
		SELECT status,COALESCE(user_id::text,''),COALESCE(school_id::text,''),
		       COALESCE((metadata->>'reservedTokens')::int,0)
		FROM ai_interactions WHERE id=$1::uuid FOR UPDATE`, reservation.InteractionID).Scan(&status, &userID, &schoolID, &reserved)
	if err != nil {
		return ai.ChatUsageReservation{}, mapError(err)
	}
	out := reservation
	out.UserID, out.SchoolID, out.EstimatedTokens = userID, schoolID, reserved
	if status != string(ai.InteractionPending) {
		out.Completed = true
		out.Status = ai.InteractionStatus(status)
		if err = r.fillChatRemainingTx(ctx, tx, &out); err != nil {
			return ai.ChatUsageReservation{}, err
		}
		return out, tx.Commit(ctx)
	}
	actual := settlement.Usage.TotalTokens
	if actual < 0 {
		actual = 0
	}
	scopes := [][2]string{{"global", "*"}, {"capability", "tutor_chat"}}
	if userID != "" {
		scopes = append(scopes, [2]string{"user", userID})
	}
	if schoolID != "" {
		scopes = append(scopes, [2]string{"school", schoolID})
	}
	if settlement.Status == ai.InteractionSuccess {
		delta := int64(actual - reserved)
		for _, scope := range scopes {
			if err = adjustDailyTx(ctx, tx, scope[0], scope[1], 0, delta, 0, 0); err != nil {
				return ai.ChatUsageReservation{}, mapError(err)
			}
		}
		if schoolID != "" {
			if _, err = tx.Exec(ctx, `UPDATE ai_school_quotas SET tokens_used=GREATEST(0,tokens_used+$2),updated_at=now() WHERE school_id=$1::uuid`, schoolID, delta); err != nil {
				return ai.ChatUsageReservation{}, mapError(err)
			}
		}
	} else {
		fallbackDelta, errorDelta := 0, 0
		if settlement.UsedFallback {
			fallbackDelta = 1
		}
		if settlement.Status == ai.InteractionError {
			errorDelta = 1
		}
		for _, scope := range scopes {
			if err = adjustDailyTx(ctx, tx, scope[0], scope[1], -1, -int64(reserved), fallbackDelta, errorDelta); err != nil {
				return ai.ChatUsageReservation{}, mapError(err)
			}
		}
		if schoolID != "" {
			if _, err = tx.Exec(ctx, `UPDATE ai_school_quotas SET tokens_used=GREATEST(0,tokens_used-$2),updated_at=now() WHERE school_id=$1::uuid`, schoolID, reserved); err != nil {
				return ai.ChatUsageReservation{}, mapError(err)
			}
		}
		actual = 0
		settlement.Usage = ai.ProviderUsage{}
	}
	responseText := settlement.ResponseText
	if len([]rune(responseText)) > 4000 {
		responseText = string([]rune(responseText)[:4000])
	}
	if _, err = tx.Exec(ctx, `
		UPDATE ai_interactions SET provider=$2,model=$3,status=$4,used_fallback=$5,latency_ms=$6,
			input_tokens=$7,output_tokens=$8,total_tokens=$9,cached_tokens=$10,usage_estimated=$11,
			response_length=$12,error_category=$13,response_text=$14
		WHERE id=$1::uuid`, reservation.InteractionID, settlement.Provider, settlement.Model, settlement.Status,
		settlement.UsedFallback, settlement.LatencyMS, settlement.Usage.InputTokens, settlement.Usage.OutputTokens,
		actual, settlement.Usage.CachedTokens, settlement.Usage.Estimated, settlement.ResponseLength,
		settlement.ErrorCategory, responseText); err != nil {
		return ai.ChatUsageReservation{}, mapError(err)
	}
	out.Completed = true
	out.Status = settlement.Status
	out.Provider = settlement.Provider
	out.Model = settlement.Model
	out.ResponseText = responseText
	if err = r.fillChatRemainingTx(ctx, tx, &out); err != nil {
		return ai.ChatUsageReservation{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return ai.ChatUsageReservation{}, err
	}
	return out, nil
}
