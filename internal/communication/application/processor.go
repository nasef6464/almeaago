package application

import (
	"context"
	"sync"
	"sync/atomic"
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

// QueueDepthReporter is an optional repository capability reporting how many
// deliveries are waiting (due now vs scheduled) so the worker can log queue
// depth instead of inferring backlog from claimed batch sizes.
type QueueDepthReporter interface {
	PendingDepth(context.Context) (due int64, scheduled int64, err error)
}

type Sender interface {
	Send(context.Context, communication.Delivery) (communication.DeliveryAttemptResult, bool)
}

// defaultSendConcurrency bounds parallel provider calls per batch. A full
// 50-item batch drained serially could take 50 item timeouts; eight workers
// keep provider pressure modest while cutting drain time roughly eightfold.
const defaultSendConcurrency = 8

type Processor struct {
	repo           DeliveryQueueRepository
	sender         Sender
	now            func() time.Time
	itemTimeout    time.Duration
	persistTimeout time.Duration
	concurrency    int

	inFlight    atomic.Int64
	maxInFlight atomic.Int64
	lastClaimed atomic.Int64
	batches     atomic.Int64
}

// QueueSnapshot is the in-process queue gauge, following the project pattern
// of ephemeral process-only metrics (see observability.HTTPSnapshot). The
// durable backlog depth comes from QueueDepthReporter against Postgres.
type QueueSnapshot struct {
	InFlight    int64 `json:"inFlight"`
	MaxInFlight int64 `json:"maxInFlight"`
	LastClaimed int64 `json:"lastClaimed"`
	Batches     int64 `json:"batches"`
}

func (p *Processor) QueueSnapshot() QueueSnapshot {
	return QueueSnapshot{
		InFlight:    p.inFlight.Load(),
		MaxInFlight: p.maxInFlight.Load(),
		LastClaimed: p.lastClaimed.Load(),
		Batches:     p.batches.Load(),
	}
}

// PendingDepth reports durable queue depth when the repository supports it.
func (p *Processor) PendingDepth(ctx context.Context) (due, scheduled int64, ok bool) {
	reporter, supported := p.repo.(QueueDepthReporter)
	if !supported {
		return 0, 0, false
	}
	depthCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	due, scheduled, err := reporter.PendingDepth(depthCtx)
	if err != nil {
		return 0, 0, false
	}
	return due, scheduled, true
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
		concurrency:    defaultSendConcurrency,
	}
}

// recipientChainKey groups deliveries that must keep claim order: same
// channel to the same recipient. Deliveries with no recipient identity share
// one chain, which degrades to the previous serial behavior for them.
func recipientChainKey(item communication.Delivery) string {
	identity := item.RecipientUserID
	if identity == "" {
		identity = item.RecipientEmail
	}
	if identity == "" {
		identity = item.RecipientPhone
	}
	return string(item.Channel) + "|" + identity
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
	workers := p.concurrency
	if workers < 1 {
		workers = 1
	}
	if workers > 16 {
		workers = 16
	}
	out := ProcessResult{Claimed: len(items)}
	p.lastClaimed.Store(int64(len(items)))
	p.batches.Add(1)
	if len(items) == 0 {
		return out, nil
	}

	// Group into per-recipient chains preserving claim order inside each
	// chain; chains run in parallel on a bounded worker pool. Each claimed
	// item is owned by exactly one chain, so no item can be sent twice.
	chainIndex := map[string]int{}
	var chains [][]communication.Delivery
	for _, item := range items {
		key := recipientChainKey(item)
		if idx, ok := chainIndex[key]; ok {
			chains[idx] = append(chains[idx], item)
		} else {
			chainIndex[key] = len(chains)
			chains = append(chains, []communication.Delivery{item})
		}
	}
	if workers > len(chains) {
		workers = len(chains)
	}

	var mu sync.Mutex
	var firstErr error
	var unstarted []communication.Delivery
	stopStarting := func() bool {
		mu.Lock()
		defer mu.Unlock()
		return firstErr != nil
	}

	jobs := make(chan []communication.Delivery)
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for chain := range jobs {
				for i, item := range chain {
					if ctx.Err() != nil || stopStarting() {
						mu.Lock()
						unstarted = append(unstarted, chain[i:]...)
						mu.Unlock()
						break
					}
					cur := p.inFlight.Add(1)
					for {
						old := p.maxInFlight.Load()
						if cur <= old || p.maxInFlight.CompareAndSwap(old, cur) {
							break
						}
					}
					sendCtx, sendCancel := context.WithTimeout(ctx, itemTimeout)
					result, ok := p.sender.Send(sendCtx, item)
					sendCancel()
					p.inFlight.Add(-1)
					now := p.now().UTC()
					// Persist the outcome with a detached bounded context so a send that
					// finished right at batch cancellation is not lost and re-sent later.
					persistCtx, persistCancel := context.WithTimeout(context.WithoutCancel(ctx), persistTimeout)
					err := p.completeAttempt(persistCtx, item, ok, result, now)
					persistCancel()
					mu.Lock()
					if err != nil {
						if firstErr == nil {
							firstErr = err
						}
						unstarted = append(unstarted, chain[i+1:]...)
						mu.Unlock()
						break
					}
					if ok {
						out.Sent++
					} else if item.RetryCount+1 >= 4 {
						out.Failed++
					} else {
						out.Retrying++
					}
					mu.Unlock()
				}
			}
		}()
	}
	for _, chain := range chains {
		jobs <- chain
	}
	close(jobs)
	wg.Wait()

	if len(unstarted) > 0 {
		p.releaseRemaining(ctx, persistTimeout, unstarted)
	}
	if firstErr != nil {
		return out, firstErr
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
