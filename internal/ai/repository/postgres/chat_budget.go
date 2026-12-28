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
	return r.ReserveProviderBudget(ctx, ai.ProviderBudgetReservation{Capability: ai.BudgetTutorChat, UserID: req.UserID, GlobalLimit: req.GlobalLimit, UserLimit: req.UserLimit, RetentionUntil: req.RetentionUntil})
}

func budgetMetadata(capability ai.BudgetCapability, userID string) (endpoint, audience, promptVersion string, manual bool, err error) {
	switch capability {
	case ai.BudgetTutorChat:
		audience = "student"
		if userID == "" {
			audience = "guest"
		}
		return "/ai/chat", audience, "", false, nil
	case ai.BudgetQuestionTutor:
		return "/ai/question-assistant", "student", "question_tutor.v1", false, nil
	case ai.BudgetAdminCopilot:
		return "/ai/admin/copilot", "admin", "admin_copilot.v1", false, nil
	case ai.BudgetProviderHealth:
		return "/ai/admin/providers/test", "admin", "", true, nil
	default:
		return "", "", "", false, ai.ErrConflict
	}
}

func (r *Repository) ReserveProviderBudget(ctx context.Context, req ai.ProviderBudgetReservation) (string, error) {
	endpoint, audience, promptVersion, manual, err := budgetMetadata(req.Capability, req.UserID)
	if err != nil {
		return "", err
	}
	if req.Capability != ai.BudgetTutorChat && req.UserID == "" {
		return "", ai.ErrConflict
	}
	if (req.QuestionID == "") != (req.QuestionVersion == 0) || (req.Capability != ai.BudgetQuestionTutor && (req.QuestionID != "" || req.ReviewCardID != "")) {
		return "", ai.ErrConflict
	}
	if req.GlobalLimit <= 0 || (req.UserID != "" && req.UserLimit <= 0) {
		return "", ai.ErrProviderBudget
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
	ok, err := reserveDailyUsage(ctx, tx, day, dailyUsageScopes(req.UserID, string(req.Capability), req.GlobalLimit, req.UserLimit))
	if err != nil {
		return "", err
	}
	if !ok {
		return "", ai.ErrProviderBudget
	}
	var id string
	err = tx.QueryRow(ctx, `INSERT INTO ai_interactions(user_id,audience,endpoint,capability,provider,status,retention_until,question_id,question_version,review_card_id,prompt_version,metadata)
        VALUES(NULLIF($1,'')::uuid,$3,$4,$5,'none','pending',$2,NULLIF($6,'')::uuid,NULLIF($7,0),NULLIF($8,'')::uuid,$9,jsonb_build_object('manualTest',$10::bool))
        RETURNING id::text`, req.UserID, req.RetentionUntil, audience, endpoint, req.Capability, req.QuestionID, req.QuestionVersion, req.ReviewCardID, promptVersion, manual).Scan(&id)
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
	return r.FinishProviderBudget(ctx, ai.ProviderBudgetFinish{Capability: ai.BudgetTutorChat, InteractionID: req.InteractionID, Dispatched: req.Dispatched, Provider: req.Provider, Model: req.Model, Status: req.Status, Usage: req.Usage, LatencyMS: req.LatencyMS, ResponseLength: req.ResponseLength})
}

func (r *Repository) FinishProviderBudget(ctx context.Context, req ai.ProviderBudgetFinish) error {
	endpoint, _, _, _, err := budgetMetadata(req.Capability, "")
	if err != nil {
		return err
	}
	if req.Status != ai.InteractionSuccess && req.Status != ai.InteractionFallback && req.Status != ai.InteractionError {
		return errors.New("invalid provider reservation outcome")
	}
	if req.Status == ai.InteractionSuccess && !req.Dispatched {
		return errors.New("provider success requires dispatch")
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	refund, fallback, failure, category := 0, 0, 0, ""
	if !req.Dispatched {
		refund = 1
		category = "provider_not_dispatched"
	} else if req.Status == ai.InteractionFallback {
		fallback = 1
		category = "provider_chain_failed"
	} else if req.Status == ai.InteractionError {
		failure = 1
		category = "provider_chain_failed"
	}
	// Categories are bounded, internal labels only; never persist provider error text.
	if req.Dispatched && req.Status == ai.InteractionError && req.Capability == ai.BudgetProviderHealth && req.ErrorCategory == "provider_probe_failed" {
		category = req.ErrorCategory
	}
	var userID, day string
	u := req.Usage
	err = tx.QueryRow(ctx, `UPDATE ai_interactions SET status=$2,provider=$3,model=$4,
        used_fallback=$5,latency_ms=$6,response_length=$7,input_tokens=$8,output_tokens=$9,
        total_tokens=$10,cached_tokens=$11,usage_estimated=$12,error_category=$13,
        metadata=metadata || jsonb_build_object('billable',$14::bool)
        WHERE id=$1::uuid AND capability=$15 AND endpoint=$16 AND status='pending'
        RETURNING COALESCE(user_id::text,''),(created_at AT TIME ZONE 'UTC')::date::text`,
		req.InteractionID, req.Status, req.Provider, req.Model, req.Status == ai.InteractionFallback,
		req.LatencyMS, req.ResponseLength, u.InputTokens, u.OutputTokens, u.TotalTokens, u.CachedTokens,
		u.Estimated, category, req.Dispatched, req.Capability, endpoint).Scan(&userID, &day)
	if err != nil {
		return mapError(err)
	}
	for _, scope := range dailyUsageScopes(userID, string(req.Capability), 0, 0) {
		tag, e := tx.Exec(ctx, `UPDATE ai_usage_daily SET request_count=request_count-$4,
            input_tokens=input_tokens+$5,output_tokens=output_tokens+$6,total_tokens=total_tokens+$7,
            cached_tokens=cached_tokens+$8,fallback_count=fallback_count+$9,error_count=error_count+$10,updated_at=now()
            WHERE day_key=$1::date AND scope_type=$2 AND scope_id=$3`,
			day, scope.kind, scope.id, refund, u.InputTokens, u.OutputTokens, u.TotalTokens, u.CachedTokens, fallback, failure)
		if e != nil {
			return e
		}
		if tag.RowsAffected() != 1 {
			return ai.ErrConflict
		}
	}
	return tx.Commit(ctx)
}
