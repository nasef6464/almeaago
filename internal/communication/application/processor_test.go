package application

import (
	"context"
	"testing"
	"time"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

type resilientQueueStub struct {
	items           []communication.Delivery
	completeCtxErrs []error
	completedIDs    []string
	completedOK     []bool
	releasedIDs     []string
	releaseCtxErrs  []error
}

func (q *resilientQueueStub) ClaimPending(context.Context, int, time.Duration) ([]communication.Delivery, error) {
	return append([]communication.Delivery(nil), q.items...), nil
}

func (q *resilientQueueStub) CompleteAttempt(ctx context.Context, id string, ok bool, _ communication.DeliveryAttemptResult, _ time.Time) error {
	q.completeCtxErrs = append(q.completeCtxErrs, ctx.Err())
	q.completedIDs = append(q.completedIDs, id)
	q.completedOK = append(q.completedOK, ok)
	return nil
}

func (q *resilientQueueStub) ReleaseClaims(ctx context.Context, ids []string) error {
	q.releaseCtxErrs = append(q.releaseCtxErrs, ctx.Err())
	q.releasedIDs = append(q.releasedIDs, ids...)
	return nil
}

type cancelOnFirstSendStub struct {
	cancel context.CancelFunc
	sent   []string
	ok     bool
}

func (s *cancelOnFirstSendStub) Send(_ context.Context, item communication.Delivery) (communication.DeliveryAttemptResult, bool) {
	s.sent = append(s.sent, item.ID)
	if len(s.sent) == 1 && s.cancel != nil {
		s.cancel()
	}
	return communication.DeliveryAttemptResult{Provider: "stub", ProviderMessageID: "msg-" + item.ID}, s.ok
}

type blockingSenderStub struct {
	hasDeadline bool
	remaining   time.Duration
}

func (s *blockingSenderStub) Send(ctx context.Context, item communication.Delivery) (communication.DeliveryAttemptResult, bool) {
	if deadline, ok := ctx.Deadline(); ok {
		s.hasDeadline = true
		s.remaining = time.Until(deadline)
	}
	<-ctx.Done()
	return communication.DeliveryAttemptResult{Provider: "stub", FailureReason: ctx.Err().Error()}, false
}

func TestProcessorPersistsCompletionAndReleasesRemainingOnCancel(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	repo := &resilientQueueStub{items: []communication.Delivery{
		{ID: "d-1", RetryCount: 0},
		{ID: "d-2", RetryCount: 0},
		{ID: "d-3", RetryCount: 0},
	}}
	sender := &cancelOnFirstSendStub{cancel: cancel, ok: true}
	processor := NewProcessor(repo, sender)

	out, err := processor.ProcessBatch(ctx, 25)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(sender.sent) != 1 || sender.sent[0] != "d-1" {
		t.Fatalf("must stop sending after cancel, sent=%v", sender.sent)
	}
	if out.Sent != 1 {
		t.Fatalf("expected d-1 counted as sent, got %#v", out)
	}
	if len(repo.completeCtxErrs) != 1 || repo.completeCtxErrs[0] != nil {
		t.Fatalf("CompleteAttempt must use a non-canceled context so sent delivery is not duplicated: %v", repo.completeCtxErrs)
	}
	if len(repo.releasedIDs) != 2 || repo.releasedIDs[0] != "d-2" || repo.releasedIDs[1] != "d-3" {
		t.Fatalf("expected unstarted claimed items released immediately, got %v", repo.releasedIDs)
	}
	if len(repo.releaseCtxErrs) != 1 || repo.releaseCtxErrs[0] != nil {
		t.Fatalf("ReleaseClaims must use a non-canceled context: %v", repo.releaseCtxErrs)
	}
}

func TestProcessorBoundsPerItemSendTimeout(t *testing.T) {
	repo := &resilientQueueStub{items: []communication.Delivery{{ID: "slow-1"}}}
	sender := &blockingSenderStub{}
	processor := NewProcessor(repo, sender)
	processor.itemTimeout = 60 * time.Millisecond

	started := time.Now()
	out, err := processor.ProcessBatch(context.Background(), 25)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !sender.hasDeadline || sender.remaining > 200*time.Millisecond {
		t.Fatalf("sender context must carry bounded item timeout, hasDeadline=%v remaining=%s", sender.hasDeadline, sender.remaining)
	}
	if elapsed := time.Since(started); elapsed > 500*time.Millisecond {
		t.Fatalf("single slow send stalled batch for %s", elapsed)
	}
	if out.Retrying != 1 || len(repo.completedOK) != 1 || repo.completedOK[0] {
		t.Fatalf("timed-out send must be marked retrying, got out=%#v completedOK=%v", out, repo.completedOK)
	}
}
