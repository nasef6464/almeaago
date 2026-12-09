package application

import (
	"context"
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
	ListDueOutboxEvents(ctx context.Context, limit int) ([]OutboxEventRecord, error)
	GetOutboxEventByEventID(ctx context.Context, eventID string) (OutboxEventRecord, error)
	UpdateOutboxEventStatus(ctx context.Context, eventID, status, lastError string, retryAfter time.Duration) error
}

// EnqueueAndDispatchEducationalEvent durably records an educational event in the
// PostgreSQL outbox before attempting synchronous dispatch. Transient failures
// remain pending in the outbox for bounded replay without breaking domain writes.
func (s *Service) EnqueueAndDispatchEducationalEvent(ctx context.Context, in rewards.EducationalEventInput) error {
	outboxRepo, ok := s.repo.(OutboxRepository)
	if !ok {
		_, err := s.ProcessVerifiedEducationalEvent(ctx, in)
		return err
	}
	if err := outboxRepo.EnqueueEducationalEvent(ctx, in); err != nil {
		return err
	}
	return s.dispatchOutboxInput(ctx, outboxRepo, in, 0)
}

func (s *Service) ProcessPendingOutbox(ctx context.Context, limit int) (OutboxProcessStats, error) {
	outboxRepo, ok := s.repo.(OutboxRepository)
	if !ok {
		return OutboxProcessStats{}, nil
	}
	due, err := outboxRepo.ListDueOutboxEvents(ctx, limit)
	if err != nil {
		return OutboxProcessStats{}, err
	}
	stats := OutboxProcessStats{Picked: len(due)}
	for _, rec := range due {
		ev, err := decodeOutboxEvent(rec)
		if err != nil {
			_ = outboxRepo.UpdateOutboxEventStatus(ctx, rec.EventID, "dead_letter", err.Error(), 0)
			stats.DeadLettered++
			continue
		}
		err = s.dispatchOutboxInput(ctx, outboxRepo, ev, rec.Attempts)
		if err == nil {
			updated, getErr := outboxRepo.GetOutboxEventByEventID(ctx, rec.EventID)
			if getErr == nil {
				switch updated.Status {
				case "processed":
					stats.Processed++
				case "skipped_disabled":
					stats.SkippedDisabled++
				case "skipped_ineligible":
					stats.SkippedIneligible++
				}
			} else {
				stats.Processed++
			}
			continue
		}
		if rec.Attempts+1 >= 10 {
			stats.DeadLettered++
		} else {
			stats.PendingRetry++
		}
	}
	return stats, nil
}

func (s *Service) dispatchOutboxInput(ctx context.Context, outboxRepo OutboxRepository, in rewards.EducationalEventInput, priorAttempts int) error {
	if s.beforeOutboxDispatch != nil {
		if err := s.beforeOutboxDispatch(ctx, in); err != nil {
			return recordOutboxFailure(ctx, outboxRepo, in.EventID, priorAttempts, err)
		}
	}
	res, err := s.ProcessVerifiedEducationalEvent(ctx, in)
	if err != nil {
		switch {
		case errors.Is(err, rewards.ErrKillSwitchActive):
			_ = outboxRepo.UpdateOutboxEventStatus(ctx, in.EventID, "skipped_disabled", err.Error(), 0)
			return nil
		case errors.Is(err, rewards.ErrInvalidInput),
			errors.Is(err, rewards.ErrNotFound):
			_ = outboxRepo.UpdateOutboxEventStatus(ctx, in.EventID, "skipped_ineligible", err.Error(), 0)
			return nil
		default:
			return recordOutboxFailure(ctx, outboxRepo, in.EventID, priorAttempts, err)
		}
	}
	if len(res.Entries) == 0 && !res.Deduplicated {
		_ = outboxRepo.UpdateOutboxEventStatus(ctx, in.EventID, "skipped_ineligible", "", 0)
		return nil
	}
	return outboxRepo.UpdateOutboxEventStatus(ctx, in.EventID, "processed", "", 0)
}

func recordOutboxFailure(ctx context.Context, outboxRepo OutboxRepository, eventID string, priorAttempts int, err error) error {
	status := "pending"
	if priorAttempts+1 >= 10 {
		status = "dead_letter"
	}
	_ = outboxRepo.UpdateOutboxEventStatus(ctx, eventID, status, err.Error(), 2*time.Second)
	return err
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
