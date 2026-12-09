package application

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type OutboxEventRecord struct {
	ID          string
	EventID     string
	EventType   string
	SubjectType string
	SubjectID   string
	RuleCode    string
	Payload     []byte
	Status      string
	Attempts    int
	LeaseToken  string
}

type OutboxProcessStats struct {
	Picked            int
	Processed         int
	SkippedDisabled   int
	SkippedIneligible int
	PendingRetry      int
	DeadLettered      int
}

type OutboxRepository interface {
	EnqueueEducationalEvent(ctx context.Context, in rewards.EducationalEventInput) error
	ClaimOutboxEventByEventID(ctx context.Context, eventID, leaseToken string, leaseTTL time.Duration) (OutboxEventRecord, bool, error)
	ClaimDueOutboxEvents(ctx context.Context, limit int, leaseToken string, leaseTTL time.Duration) ([]OutboxEventRecord, error)
	GetOutboxEventByEventID(ctx context.Context, eventID string) (OutboxEventRecord, error)
	CompleteOutboxEventWithLease(ctx context.Context, eventID, leaseToken, nextStatus, lastError string, retryAfter time.Duration) error
}

const defaultOutboxLeaseTTL = 30 * time.Second

func newLeaseToken() string {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return time.Now().UTC().Format(time.RFC3339Nano)
	}
	return hex.EncodeToString(b[:])
}

// EnqueueAndDispatchEducationalEvent durably records an educational event in the
// PostgreSQL outbox, claims an exclusive lease, and dispatches from the canonical
// persisted payload. Terminal states (processed/skipped_*/dead_letter) are immutable.
func (s *Service) EnqueueAndDispatchEducationalEvent(ctx context.Context, in rewards.EducationalEventInput) error {
	outboxRepo, ok := s.repo.(OutboxRepository)
	if !ok {
		_, err := s.ProcessVerifiedEducationalEvent(ctx, in)
		return err
	}
	if err := outboxRepo.EnqueueEducationalEvent(ctx, in); err != nil {
		return err
	}
	lease := newLeaseToken()
	rec, claimed, err := outboxRepo.ClaimOutboxEventByEventID(ctx, in.EventID, lease, defaultOutboxLeaseTTL)
	if err != nil {
		return err
	}
	if !claimed {
		return nil
	}
	return s.dispatchClaimedOutboxRecord(ctx, outboxRepo, rec)
}

func (s *Service) ProcessPendingOutbox(ctx context.Context, limit int) (OutboxProcessStats, error) {
	outboxRepo, ok := s.repo.(OutboxRepository)
	if !ok {
		return OutboxProcessStats{}, nil
	}
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	var stats OutboxProcessStats
	var failures error
	// Claim one record just before dispatch; later items cannot expire in a
	// sequential worker's preclaimed batch.
	for stats.Picked < limit {
		due, err := outboxRepo.ClaimDueOutboxEvents(ctx, 1, newLeaseToken(), defaultOutboxLeaseTTL)
		if err != nil {
			return stats, errors.Join(failures, err)
		}
		if len(due) == 0 {
			break
		}
		rec := due[0]
		stats.Picked++
		dispatchErr := s.dispatchClaimedOutboxRecord(ctx, outboxRepo, rec)
		failures = errors.Join(failures, dispatchErr)
		updated, getErr := outboxRepo.GetOutboxEventByEventID(ctx, rec.EventID)
		if getErr != nil {
			failures = errors.Join(failures, getErr)
			continue
		}
		switch updated.Status {
		case "processed":
			stats.Processed++
		case "skipped_disabled":
			stats.SkippedDisabled++
		case "skipped_ineligible":
			stats.SkippedIneligible++
		case "pending":
			stats.PendingRetry++
		case "dead_letter":
			stats.DeadLettered++
		case "processing":
			failures = errors.Join(failures, rewards.ErrConflict)
		}
	}
	return stats, failures
}

func (s *Service) dispatchClaimedOutboxRecord(ctx context.Context, outboxRepo OutboxRepository, rec OutboxEventRecord) error {
	ev, decodeErr := decodeOutboxEvent(rec)
	if decodeErr != nil {
		return outboxRepo.CompleteOutboxEventWithLease(ctx, rec.EventID, rec.LeaseToken, "dead_letter", decodeErr.Error(), 0)
	}
	if s.beforeOutboxDispatch != nil {
		if err := s.beforeOutboxDispatch(ctx, ev); err != nil {
			if statusErr := recordOutboxFailureWithLease(ctx, outboxRepo, rec, err); statusErr != nil {
				return statusErr
			}
			return err
		}
	}
	res, err := s.ProcessVerifiedEducationalEvent(ctx, ev)
	if err != nil {
		switch {
		case errors.Is(err, rewards.ErrKillSwitchActive):
			return outboxRepo.CompleteOutboxEventWithLease(ctx, rec.EventID, rec.LeaseToken, "skipped_disabled", err.Error(), 0)
		case errors.Is(err, rewards.ErrInvalidInput),
			errors.Is(err, rewards.ErrNotFound):
			return outboxRepo.CompleteOutboxEventWithLease(ctx, rec.EventID, rec.LeaseToken, "skipped_ineligible", err.Error(), 0)
		default:
			if statusErr := recordOutboxFailureWithLease(ctx, outboxRepo, rec, err); statusErr != nil {
				return statusErr
			}
			return err
		}
	}
	if len(res.Entries) == 0 && !res.Deduplicated {
		return outboxRepo.CompleteOutboxEventWithLease(ctx, rec.EventID, rec.LeaseToken, "skipped_ineligible", "", 0)
	}
	return outboxRepo.CompleteOutboxEventWithLease(ctx, rec.EventID, rec.LeaseToken, "processed", "", 0)
}

func recordOutboxFailureWithLease(ctx context.Context, outboxRepo OutboxRepository, rec OutboxEventRecord, err error) error {
	status := "pending"
	if rec.Attempts+1 >= 10 {
		status = "dead_letter"
	}
	return outboxRepo.CompleteOutboxEventWithLease(ctx, rec.EventID, rec.LeaseToken, status, err.Error(), 2*time.Second)
}

func decodeOutboxEvent(rec OutboxEventRecord) (rewards.EducationalEventInput, error) {
	var p struct {
		UserID         string         `json:"userId"`
		EventType      string         `json:"eventType"`
		EventID        string         `json:"eventId"`
		RuleCode       string         `json:"ruleCode"`
		PreviousStatus string         `json:"previousStatus"`
		NewStatus      string         `json:"newStatus"`
		AccuracyPct    *int           `json:"accuracyPct"`
		Metadata       map[string]any `json:"metadata"`
	}
	if len(rec.Payload) > 0 {
		if err := json.Unmarshal(rec.Payload, &p); err != nil {
			return rewards.EducationalEventInput{}, err
		}
	}
	if p.UserID == "" {
		p.UserID = rec.SubjectID
	}
	if p.EventType == "" {
		p.EventType = rec.EventType
	}
	if p.EventID == "" {
		p.EventID = rec.EventID
	}
	if p.RuleCode == "" {
		p.RuleCode = rec.RuleCode
	}
	return rewards.EducationalEventInput{
		UserID:         p.UserID,
		EventType:      p.EventType,
		EventID:        p.EventID,
		RuleCode:       p.RuleCode,
		PreviousStatus: p.PreviousStatus,
		NewStatus:      p.NewStatus,
		AccuracyPct:    p.AccuracyPct,
		Metadata:       p.Metadata,
	}, nil
}
