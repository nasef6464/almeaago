package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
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

func (r *Repository) ClaimOutboxEventByEventID(ctx context.Context, eventID, leaseToken string, leaseTTL time.Duration) (rewardsapp.OutboxEventRecord, bool, error) {
	var rec rewardsapp.OutboxEventRecord
	err := r.db.QueryRow(ctx, `
UPDATE reward_event_outbox
SET status = 'processing',
    locked_until = now() + ($3::bigint * interval '1 millisecond'),
    lease_token = $2,
    updated_at = now()
WHERE event_id = $1
  AND (
    status = 'pending'
    OR (status = 'processing' AND (locked_until IS NULL OR locked_until < now()))
  )
  AND next_attempt_at <= now()
RETURNING id::text, event_id, event_type, subject_type, subject_id::text, rule_code, payload, status, attempts, lease_token
`, eventID, leaseToken, leaseTTL.Milliseconds()).Scan(
		&rec.ID, &rec.EventID, &rec.EventType, &rec.SubjectType, &rec.SubjectID,
		&rec.RuleCode, &rec.Payload, &rec.Status, &rec.Attempts, &rec.LeaseToken,
	)
	if err == nil {
		return rec, true, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return rewardsapp.OutboxEventRecord{}, false, mapError(err)
	}
	existing, getErr := r.GetOutboxEventByEventID(ctx, eventID)
	if getErr != nil {
		return rewardsapp.OutboxEventRecord{}, false, getErr
	}
	return existing, false, nil
}

func (r *Repository) ClaimDueOutboxEvents(ctx context.Context, limit int, leaseToken string, leaseTTL time.Duration) ([]rewardsapp.OutboxEventRecord, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := r.db.Query(ctx, `
WITH due AS (
  SELECT id
  FROM reward_event_outbox
  WHERE (
    status = 'pending'
    OR (status = 'processing' AND (locked_until IS NULL OR locked_until < now()))
  )
    AND next_attempt_at <= now()
  ORDER BY created_at ASC, id ASC
  LIMIT $1
  FOR UPDATE SKIP LOCKED
)
UPDATE reward_event_outbox o
SET status = 'processing',
    locked_until = now() + ($3::bigint * interval '1 millisecond'),
    lease_token = $2,
    updated_at = now()
FROM due
WHERE o.id = due.id
RETURNING o.id::text, o.event_id, o.event_type, o.subject_type, o.subject_id::text, o.rule_code, o.payload, o.status, o.attempts, o.lease_token
`, limit, leaseToken, leaseTTL.Milliseconds())
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := make([]rewardsapp.OutboxEventRecord, 0, limit)
	for rows.Next() {
		var rec rewardsapp.OutboxEventRecord
		if err := rows.Scan(&rec.ID, &rec.EventID, &rec.EventType, &rec.SubjectType, &rec.SubjectID, &rec.RuleCode, &rec.Payload, &rec.Status, &rec.Attempts, &rec.LeaseToken); err != nil {
			return nil, mapError(err)
		}
		out = append(out, rec)
	}
	return out, rows.Err()
}

func (r *Repository) GetOutboxEventByEventID(ctx context.Context, eventID string) (rewardsapp.OutboxEventRecord, error) {
	var rec rewardsapp.OutboxEventRecord
	err := r.db.QueryRow(ctx, `
SELECT id::text, event_id, event_type, subject_type, subject_id::text, rule_code, payload, status, attempts, lease_token
FROM reward_event_outbox
WHERE event_id = $1
`, eventID).Scan(&rec.ID, &rec.EventID, &rec.EventType, &rec.SubjectType, &rec.SubjectID, &rec.RuleCode, &rec.Payload, &rec.Status, &rec.Attempts, &rec.LeaseToken)
	if err != nil {
		return rewardsapp.OutboxEventRecord{}, mapError(err)
	}
	return rec, nil
}

func (r *Repository) CompleteOutboxEventWithLease(ctx context.Context, eventID, leaseToken, nextStatus, lastError string, retryAfter time.Duration) error {
	var processedAt *time.Time
	if nextStatus == "processed" || nextStatus == "skipped_disabled" || nextStatus == "skipped_ineligible" {
		now := time.Now().UTC()
		processedAt = &now
	}
	nextAttempt := time.Now().UTC().Add(retryAfter)
	tag, err := r.db.Exec(ctx, `
UPDATE reward_event_outbox
SET status = $3,
    attempts = attempts + 1,
    last_error = $4,
    next_attempt_at = $5,
    locked_until = NULL,
    lease_token = '',
    processed_at = COALESCE($6, processed_at),
    updated_at = now()
WHERE event_id = $1
  AND status = 'processing'
  AND lease_token = $2
`, eventID, leaseToken, nextStatus, lastError, nextAttempt, processedAt)
	if err != nil {
		return mapError(err)
	}
	if tag.RowsAffected() == 0 {
		return rewards.ErrConflict
	}
	return nil
}
