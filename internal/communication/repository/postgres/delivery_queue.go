package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

// ReleaseClaims makes unstarted claimed deliveries immediately eligible again
// without touching already-delivered or permanently failed rows.
func (r *Repository) ReleaseClaims(ctx context.Context, ids []string) error {
	if len(ids) == 0 {
		return nil
	}
	_, err := r.db.Exec(ctx, `
		UPDATE notification_deliveries
		SET next_attempt_at=now(), updated_at=now()
		WHERE id = ANY($1::uuid[])
		  AND channel IN ('email','whatsapp')
		  AND status='retrying'
		  AND sent_at IS NULL
	`, ids)
	return err
}

// ReleaseClaimedLeases releases only unstarted deliveries whose active
// next_attempt_at lease deadline still matches the caller's claim.
func (r *Repository) ReleaseClaimedLeases(ctx context.Context, leases []communication.DeliveryLease) error {
	if len(leases) == 0 {
		return nil
	}
	ids := make([]string, 0, len(leases))
	deadlines := make([]time.Time, 0, len(leases))
	for _, lease := range leases {
		if lease.ID == "" || lease.NextAttemptAt == nil {
			continue
		}
		ids = append(ids, lease.ID)
		deadlines = append(deadlines, *lease.NextAttemptAt)
	}
	if len(ids) == 0 {
		return nil
	}
	_, err := r.db.Exec(ctx, `
		UPDATE notification_deliveries d
		SET next_attempt_at=now(), updated_at=now()
		FROM unnest($1::uuid[], $2::timestamptz[]) AS lease(id, next_attempt_at)
		WHERE d.id = lease.id
		  AND d.next_attempt_at = lease.next_attempt_at
		  AND d.channel IN ('email','whatsapp')
		  AND d.status='retrying'
		  AND d.sent_at IS NULL
	`, ids, deadlines)
	return err
}

// CompleteAttemptWithLease persists an attempt outcome while fencing stale
// failure writes against the caller's claimed next_attempt_at deadline. A
// confirmed send still transitions non-sent rows to 'sent' to prevent
// duplicate provider delivery.
func (r *Repository) CompleteAttemptWithLease(
	ctx context.Context,
	deliveryID string,
	expectedLease *time.Time,
	success bool,
	result communication.DeliveryAttemptResult,
	now time.Time,
) error {
	return r.completeAttempt(ctx, deliveryID, expectedLease, success, result, now)
}

func (r *Repository) completeAttempt(
	ctx context.Context,
	deliveryID string,
	expectedLease *time.Time,
	success bool,
	result communication.DeliveryAttemptResult,
	now time.Time,
) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var retryCount int
	var status string
	var currentNextAttemptAt *time.Time
	err = tx.QueryRow(ctx, `
		SELECT retry_count, status, next_attempt_at
		FROM notification_deliveries
		WHERE id=$1::uuid AND channel IN ('email','whatsapp')
		FOR UPDATE
	`, deliveryID).Scan(&retryCount, &status, &currentNextAttemptAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return communication.ErrNotFound
	}
	if err != nil {
		return err
	}
	// Once delivered, a delayed retry/failure callback must never regress state
	// back to retrying/failed and cause duplicate delivery.
	if status == string(communication.DeliverySent) {
		return tx.Commit(ctx)
	}
	// A stale worker whose lease expired and was reclaimed (or finalized) must
	// never overwrite retry_count, failure_reason, or the new owner's deadline.
	if !success && expectedLease != nil {
		if status != string(communication.DeliveryRetrying) || currentNextAttemptAt == nil || !currentNextAttemptAt.Equal(*expectedLease) {
			return tx.Commit(ctx)
		}
	}

	if success {
		_, err = tx.Exec(ctx, `
			UPDATE notification_deliveries
			SET status='sent',provider=$2,provider_message_id=$3,failure_reason='',
			    sent_at=$4,next_attempt_at=NULL,updated_at=$4
			WHERE id=$1::uuid
		`, deliveryID, result.Provider, result.ProviderMessageID, now)
		if err != nil {
			return err
		}
		return tx.Commit(ctx)
	}

	nextRetryCount := retryCount + 1
	if nextRetryCount >= 4 {
		_, err = tx.Exec(ctx, `
			UPDATE notification_deliveries
			SET status='failed',provider=$2,failure_reason=$3,retry_count=$4,
			    next_attempt_at=NULL,updated_at=$5
			WHERE id=$1::uuid
		`, deliveryID, result.Provider, result.FailureReason, nextRetryCount, now)
		if err != nil {
			return err
		}
		return tx.Commit(ctx)
	}

	backoff := time.Minute * time.Duration(1<<(nextRetryCount-1))
	nextAttempt := now.Add(backoff)
	_, err = tx.Exec(ctx, `
		UPDATE notification_deliveries
		SET status='retrying',provider=$2,failure_reason=$3,retry_count=$4,
		    next_attempt_at=$5,updated_at=$6
		WHERE id=$1::uuid
	`, deliveryID, result.Provider, result.FailureReason, nextRetryCount, nextAttempt, now)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// PendingDepth counts waiting email/WhatsApp deliveries: due now (eligible
// for the next claim) vs scheduled for a future retry/lease deadline. One
// aggregate scan over the claim predicate; the worker logs it per batch.
func (r *Repository) PendingDepth(ctx context.Context) (due int64, scheduled int64, err error) {
	err = r.db.QueryRow(ctx, `
		SELECT
			count(*) FILTER (WHERE next_attempt_at IS NULL OR next_attempt_at <= now()),
			count(*) FILTER (WHERE next_attempt_at > now())
		FROM notification_deliveries
		WHERE channel IN ('email','whatsapp')
		  AND status IN ('pending','retrying')
	`).Scan(&due, &scheduled)
	return due, scheduled, err
}
