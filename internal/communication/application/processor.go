package application

import (
	"context"
	"time"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

type DeliveryQueueRepository interface {
	ClaimPending(context.Context, int, time.Duration) ([]communication.Delivery, error)
	CompleteAttempt(context.Context, string, bool, communication.DeliveryAttemptResult, time.Time) error
}

// ClaimReleaser is an optional repository capability that immediately frees
// unstarted claimed deliveries when a batch shuts down early.
type ClaimReleaser interface {
	ReleaseClaims(context.Context, []string) error
}

// LeaseAwareDeliveryQueue is an optional repository capability that fences
// failure persistence against the caller's claimed next_attempt_at deadline.
type LeaseAwareDeliveryQueue interface {
	CompleteAttemptWithLease(context.Context, string, *time.Time, bool, communication.DeliveryAttemptResult, time.Time) error
}

// LeaseReleaser is an optional repository capability that releases only
// unstarted claimed deliveries still owned by the caller's lease deadline.
type LeaseReleaser interface {
	ReleaseClaimedLeases(context.Context, []communication.DeliveryLease) error
}

type Sender interface {
	Send(context.Context, communication.Delivery) (communication.DeliveryAttemptResult, bool)
}

type Processor struct {
	repo           DeliveryQueueRepository
	sender         Sender
	now            func() time.Time
	itemTimeout    time.Duration
	persistTimeout time.Duration
}

type ProcessResult struct {
	Claimed  int `json:"claimed"`
	Sent     int `json:"sent"`
	Retrying int `json:"retrying"`
	Failed   int `json:"failed"`
}

func NewProcessor(repo DeliveryQueueRepository, sender Sender) *Processor {
	return &Processor{
		repo:           repo,
		sender:         sender,
		now:            time.Now,
		itemTimeout:    15 * time.Second,
		persistTimeout: 5 * time.Second,
	}
}

func (p *Processor) ProcessBatch(ctx context.Context, limit int) (ProcessResult, error) {
	if limit < 1 {
		limit = 25
	}
	if limit > 50 {
		limit = 50
	}
	items, err := p.repo.ClaimPending(ctx, limit, 5*time.Minute)
	if err != nil {
		return ProcessResult{}, err
	}
	itemTimeout := p.itemTimeout
	if itemTimeout <= 0 {
		itemTimeout = 15 * time.Second
	}
	persistTimeout := p.persistTimeout
	if persistTimeout <= 0 {
		persistTimeout = 5 * time.Second
	}
	out := ProcessResult{Claimed: len(items)}
	for i, item := range items {
		if ctx.Err() != nil {
			p.releaseRemaining(ctx, persistTimeout, items[i:])
			return out, nil
		}
		sendCtx, sendCancel := context.WithTimeout(ctx, itemTimeout)
		result, ok := p.sender.Send(sendCtx, item)
		sendCancel()
		now := p.now().UTC()
		// Persist the outcome with a detached bounded context so a send that
		// finished right at batch cancellation is not lost and re-sent later.
		persistCtx, persistCancel := context.WithTimeout(context.WithoutCancel(ctx), persistTimeout)
		err = p.completeAttempt(persistCtx, item, ok, result, now)
		persistCancel()
		if err != nil {
			if i+1 < len(items) {
				p.releaseRemaining(ctx, persistTimeout, items[i+1:])
			}
			return out, err
		}
		if ok {
			out.Sent++
			continue
		}
		if item.RetryCount+1 >= 4 {
			out.Failed++
		} else {
			out.Retrying++
		}
	}
	return out, nil
}

func (p *Processor) completeAttempt(
	ctx context.Context,
	item communication.Delivery,
	ok bool,
	result communication.DeliveryAttemptResult,
	now time.Time,
) error {
	if leaseAware, supported := p.repo.(LeaseAwareDeliveryQueue); supported && item.NextAttemptAt != nil {
		return leaseAware.CompleteAttemptWithLease(ctx, item.ID, item.NextAttemptAt, ok, result, now)
	}
	return p.repo.CompleteAttempt(ctx, item.ID, ok, result, now)
}

func (p *Processor) releaseRemaining(ctx context.Context, persistTimeout time.Duration, remaining []communication.Delivery) {
	if len(remaining) == 0 {
		return
	}
	if leaseReleaser, supported := p.repo.(LeaseReleaser); supported {
		leases := make([]communication.DeliveryLease, 0, len(remaining))
		for _, item := range remaining {
			leases = append(leases, communication.DeliveryLease{ID: item.ID, NextAttemptAt: item.NextAttemptAt})
		}
		releaseCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), persistTimeout)
		defer cancel()
		_ = leaseReleaser.ReleaseClaimedLeases(releaseCtx, leases)
		return
	}
	releaser, ok := p.repo.(ClaimReleaser)
	if !ok {
		return
	}
	ids := make([]string, 0, len(remaining))
	for _, item := range remaining {
		ids = append(ids, item.ID)
	}
	releaseCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), persistTimeout)
	defer cancel()
	_ = releaser.ReleaseClaims(releaseCtx, ids)
}
