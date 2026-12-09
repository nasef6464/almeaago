package postgres

import (
	"context"
	"encoding/json"
	"time"

	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func (r *Repository) EnqueueEducationalEvent(ctx context.Context, in rewards.EducationalEventInput) error {
	payload := map[string]any{
		"userId":         in.UserID,
		"eventType":      in.EventType,
		"eventId":        in.EventID,
		"ruleCode":       in.RuleCode,
		"previousStatus": in.PreviousStatus,
		"newStatus":      in.NewStatus,
		"accuracyPct":    in.AccuracyPct,
		"metadata":       in.Metadata,
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	_, err = r.db.Exec(ctx, `
INSERT INTO reward_event_outbox(event_id, event_type, subject_type, subject_id, rule_code, payload)
VALUES($1, $2, 'student', $3::uuid, $4, $5::jsonb)
ON CONFLICT (event_id) DO NOTHING
`, in.EventID, in.EventType, in.UserID, in.RuleCode, raw)
	return mapError(err)
}

func (r *Repository) ListDueOutboxEvents(ctx context.Context, limit int) ([]rewardsapp.OutboxEventRecord, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := r.db.Query(ctx, `
SELECT id::text, event_id, event_type, subject_type, subject_id::text, rule_code, payload, status, attempts
FROM reward_event_outbox
WHERE status = 'pending' AND next_attempt_at <= now()
ORDER BY created_at ASC, id ASC
LIMIT $1
`, limit)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := make([]rewardsapp.OutboxEventRecord, 0, limit)
	for rows.Next() {
		var rec rewardsapp.OutboxEventRecord
		if err := rows.Scan(&rec.ID, &rec.EventID, &rec.EventType, &rec.SubjectType, &rec.SubjectID, &rec.RuleCode, &rec.Payload, &rec.Status, &rec.Attempts); err != nil {
			return nil, mapError(err)
		}
		out = append(out, rec)
	}
	return out, rows.Err()
}

func (r *Repository) GetOutboxEventByEventID(ctx context.Context, eventID string) (rewardsapp.OutboxEventRecord, error) {
	var rec rewardsapp.OutboxEventRecord
	err := r.db.QueryRow(ctx, `
SELECT id::text, event_id, event_type, subject_type, subject_id::text, rule_code, payload, status, attempts
FROM reward_event_outbox
WHERE event_id = $1
`, eventID).Scan(&rec.ID, &rec.EventID, &rec.EventType, &rec.SubjectType, &rec.SubjectID, &rec.RuleCode, &rec.Payload, &rec.Status, &rec.Attempts)
	if err != nil {
		return rewardsapp.OutboxEventRecord{}, mapError(err)
	}
	return rec, nil
}

func (r *Repository) UpdateOutboxEventStatus(ctx context.Context, eventID, status, lastError string, retryAfter time.Duration) error {
	var processedAt *time.Time
	if status == "processed" || status == "skipped_disabled" || status == "skipped_ineligible" {
		now := time.Now().UTC()
		processedAt = &now
	}
	nextAttempt := time.Now().UTC().Add(retryAfter)
	_, err := r.db.Exec(ctx, `
UPDATE reward_event_outbox
SET status = $2,
    attempts = attempts + 1,
    last_error = $3,
    next_attempt_at = $4,
    processed_at = COALESCE($5, processed_at),
    updated_at = now()
WHERE event_id = $1
`, eventID, status, lastError, nextAttempt, processedAt)
	return mapError(err)
}
