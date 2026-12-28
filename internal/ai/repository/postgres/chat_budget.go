package postgres

import (
	"context"
	"errors"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

// ReserveChatBudget records one logical provider request before anything is
// dispatched. It uses the same persistent global/user counters as generation;
// Redis outages or multiple API processes cannot reset this reservation.
func (r *Repository) ReserveChatBudget(ctx context.Context, req ai.ChatBudgetReservation) (string, error) {
	if req.GlobalLimit <= 0 || (req.UserID != "" && req.UserLimit <= 0) {
		return "", ai.ErrChatBudget
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	var day string
	if err = tx.QueryRow(ctx, `SELECT (now() AT TIME ZONE 'UTC')::date::text`).Scan(&day); err != nil {
		return "", err
	}
	ok, err := reserveDailyUsage(ctx, tx, day, dailyUsageScopes(req.UserID, "tutor_chat", req.GlobalLimit, req.UserLimit))
	if err != nil {
		return "", err
	}
	if !ok {
		return "", ai.ErrChatBudget
	}
	var id string
	err = tx.QueryRow(ctx, `INSERT INTO ai_interactions(user_id,audience,endpoint,capability,provider,status,retention_until)
        VALUES(NULLIF($1,'')::uuid,CASE WHEN $1='' THEN 'guest' ELSE 'student' END,'/ai/chat','tutor_chat','none','pending',$2)
        RETURNING id::text`, req.UserID, req.RetentionUntil).Scan(&id)
	if err != nil {
		return "", mapError(err)
	}
	if err = tx.Commit(ctx); err != nil {
		return "", err
	}
	return id, nil
}

// FinishChatBudget is a compare-and-set finalization. An ambiguous or failed
// commit leaves the original debit in place; a second finalization cannot
// increment counters or refund twice. UTC date is from the reserved row.
func (r *Repository) FinishChatBudget(ctx context.Context, req ai.ChatBudgetFinish) error {
	if req.Status != ai.InteractionSuccess && req.Status != ai.InteractionFallback {
		return errors.New("invalid chat reservation outcome")
	}
	if req.Status == ai.InteractionSuccess && !req.Dispatched {
		return errors.New("chat success requires dispatch")
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	refund, fallback, category := 0, 0, ""
	if !req.Dispatched {
		refund = 1
		category = "provider_not_dispatched"
	} else if req.Status == ai.InteractionFallback {
		fallback = 1
		category = "provider_chain_failed"
	}
	var userID, day string
	u := req.Usage
	err = tx.QueryRow(ctx, `UPDATE ai_interactions SET status=$2,provider=$3,model=$4,
        used_fallback=$5,latency_ms=$6,response_length=$7,input_tokens=$8,output_tokens=$9,
        total_tokens=$10,cached_tokens=$11,usage_estimated=$12,error_category=$13,
        metadata=jsonb_build_object('billable',$14::bool)
        WHERE id=$1::uuid AND capability='tutor_chat' AND endpoint='/ai/chat' AND status='pending'
        RETURNING COALESCE(user_id::text,''),(created_at AT TIME ZONE 'UTC')::date::text`,
		req.InteractionID, req.Status, req.Provider, req.Model, req.Status == ai.InteractionFallback,
		req.LatencyMS, req.ResponseLength, u.InputTokens, u.OutputTokens, u.TotalTokens, u.CachedTokens,
		u.Estimated, category, req.Dispatched).Scan(&userID, &day)
	if err != nil {
		return mapError(err)
	}
	for _, scope := range dailyUsageScopes(userID, "tutor_chat", 0, 0) {
		tag, e := tx.Exec(ctx, `UPDATE ai_usage_daily SET request_count=request_count-$4,
            input_tokens=input_tokens+$5,output_tokens=output_tokens+$6,total_tokens=total_tokens+$7,
            cached_tokens=cached_tokens+$8,fallback_count=fallback_count+$9,updated_at=now()
            WHERE day_key=$1::date AND scope_type=$2 AND scope_id=$3`,
			day, scope.kind, scope.id, refund, u.InputTokens, u.OutputTokens, u.TotalTokens, u.CachedTokens, fallback)
		if e != nil {
			return e
		}
		if tag.RowsAffected() != 1 {
			return ai.ErrConflict
		}
	}
	return tx.Commit(ctx)
}
