package application

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

type parallelQueueStub struct {
	items     []communication.Delivery
	mu        sync.Mutex
	completed []string
	released  []string
}

func (q *parallelQueueStub) ClaimPending(context.Context, int, time.Duration) ([]communication.Delivery, error) {
	return append([]communication.Delivery(nil), q.items...), nil
}

func (q *parallelQueueStub) CompleteAttempt(_ context.Context, id string, _ bool, _ communication.DeliveryAttemptResult, _ time.Time) error {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.completed = append(q.completed, id)
	return nil
}

func (q *parallelQueueStub) ReleaseClaims(_ context.Context, ids []string) error {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.released = append(q.released, ids...)
	return nil
}

type slowSenderStub struct {
	delay       time.Duration
	inFlight    atomic.Int64
	maxInFlight atomic.Int64
	mu          sync.Mutex
	started     []string
	finished    []string
}

func (s *slowSenderStub) Send(ctx context.Context, item communication.Delivery) (communication.DeliveryAttemptResult, bool) {
	cur := s.inFlight.Add(1)
	for {
		old := s.maxInFlight.Load()
		if cur <= old || s.maxInFlight.CompareAndSwap(old, cur) {
			break
		}
	}
	s.mu.Lock()
	s.started = append(s.started, item.ID)
	s.mu.Unlock()
	select {
	case <-time.After(s.delay):
	case <-ctx.Done():
	}
	s.mu.Lock()
	s.finished = append(s.finished, item.ID)
	s.mu.Unlock()
	s.inFlight.Add(-1)
	return communication.DeliveryAttemptResult{Provider: "stub"}, true
}

// A 50-item batch of independent recipients must not drain one slow provider
// call at a time: bounded parallelism, every item completed exactly once.
func TestProcessorDrainsBatchWithBoundedParallelism(t *testing.T) {
	items := make([]communication.Delivery, 0, 24)
	for i := 0; i < 24; i++ {
		items = append(items, communication.Delivery{
			ID:              fmt.Sprintf("d-%02d", i),
			Channel:         communication.ChannelEmail,
			RecipientUserID: fmt.Sprintf("user-%02d", i),
		})
	}
	repo := &parallelQueueStub{items: items}
	sender := &slowSenderStub{delay: 50 * time.Millisecond}
	processor := NewProcessor(repo, sender)

	started := time.Now()
	out, err := processor.ProcessBatch(context.Background(), 50)
	elapsed := time.Since(started)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if out.Claimed != 24 || out.Sent != 24 {
		t.Fatalf("expected all 24 sent, got %#v", out)
	}
	if len(repo.completed) != 24 || len(repo.released) != 0 {
		t.Fatalf("completed=%d released=%v", len(repo.completed), repo.released)
	}
	seen := map[string]int{}
	for _, id := range repo.completed {
		seen[id]++
	}
	for _, item := range items {
		if seen[item.ID] != 1 {
			t.Fatalf("delivery %s completed %d times", item.ID, seen[item.ID])
		}
	}
	if max := sender.maxInFlight.Load(); max < 4 || max > 8 {
		t.Fatalf("parallelism must be bounded and real: max in flight=%d", max)
	}
	// Serial would take >= 24*50ms = 1.2s.
	if elapsed > 700*time.Millisecond {
		t.Fatalf("batch drained too slowly: %s (serial behavior)", elapsed)
	}
}

// Deliveries to the same recipient on the same channel keep claim order even
// while other recipients proceed in parallel.
func TestProcessorPreservesPerRecipientOrder(t *testing.T) {
	items := []communication.Delivery{
		{ID: "a-1", Channel: communication.ChannelWhatsApp, RecipientPhone: "+966500000001"},
		{ID: "b-1", Channel: communication.ChannelWhatsApp, RecipientPhone: "+966500000002"},
		{ID: "a-2", Channel: communication.ChannelWhatsApp, RecipientPhone: "+966500000001"},
		{ID: "b-2", Channel: communication.ChannelWhatsApp, RecipientPhone: "+966500000002"},
		{ID: "a-3", Channel: communication.ChannelWhatsApp, RecipientPhone: "+966500000001"},
	}
	repo := &parallelQueueStub{items: items}
	sender := &slowSenderStub{delay: 20 * time.Millisecond}
	processor := NewProcessor(repo, sender)

	out, err := processor.ProcessBatch(context.Background(), 50)
	if err != nil || out.Sent != 5 {
		t.Fatalf("out=%#v err=%v", out, err)
	}
	pos := map[string]int{}
	for i, id := range sender.finished {
		pos[id] = i
	}
	if !(pos["a-1"] < pos["a-2"] && pos["a-2"] < pos["a-3"]) {
		t.Fatalf("same-recipient order broken: finished=%v", sender.finished)
	}
	if !(pos["b-1"] < pos["b-2"]) {
		t.Fatalf("same-recipient order broken: finished=%v", sender.finished)
	}
}
