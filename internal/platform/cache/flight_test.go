package cache

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestFlightGroupCoalescesConcurrentLoads(t *testing.T) {
	var group FlightGroup
	var loads atomic.Int64
	load := func(context.Context) (any, error) {
		loads.Add(1)
		time.Sleep(50 * time.Millisecond)
		return "bootstrap", nil
	}
	const callers = 32
	var wg sync.WaitGroup
	results := make([]any, callers)
	sharedCount := atomic.Int64{}
	for i := 0; i < callers; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			val, err, shared := group.Do(context.Background(), "taxonomy:full", load)
			if err != nil {
				t.Errorf("caller %d: %v", i, err)
			}
			if shared {
				sharedCount.Add(1)
			}
			results[i] = val
		}(i)
	}
	wg.Wait()
	if loads.Load() != 1 {
		t.Fatalf("32 concurrent misses must coalesce to 1 load, got %d", loads.Load())
	}
	if sharedCount.Load() != callers-1 {
		t.Fatalf("expected %d shared results, got %d", callers-1, sharedCount.Load())
	}
	for i, val := range results {
		if val != "bootstrap" {
			t.Fatalf("caller %d got %v", i, val)
		}
	}
	// After completion the next caller loads again (no stale pinning).
	if _, _, shared := group.Do(context.Background(), "taxonomy:full", load); shared || loads.Load() != 2 {
		t.Fatalf("post-flight call must load fresh: shared=%v loads=%d", shared, loads.Load())
	}
}

func TestFlightGroupWaiterCancelAndLeaderDetach(t *testing.T) {
	var group FlightGroup
	release := make(chan struct{})
	leaderCtx, cancelLeader := context.WithCancel(context.Background())
	leaderDone := make(chan error, 1)
	go func() {
		_, err, _ := group.Do(leaderCtx, "k", func(ctx context.Context) (any, error) {
			<-release
			return nil, ctx.Err()
		})
		leaderDone <- err
	}()
	// Let the leader register, then cancel its context: the load context is
	// detached, so the load must not observe the cancellation.
	time.Sleep(20 * time.Millisecond)
	cancelLeader()

	waiterCtx, cancelWaiter := context.WithCancel(context.Background())
	waiterDone := make(chan error, 1)
	go func() {
		_, err, _ := group.Do(waiterCtx, "k", func(context.Context) (any, error) {
			return nil, errors.New("waiter must not load")
		})
		waiterDone <- err
	}()
	time.Sleep(20 * time.Millisecond)
	cancelWaiter()
	if err := <-waiterDone; !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled waiter must stop waiting, got %v", err)
	}
	close(release)
	if err := <-leaderDone; err != nil {
		t.Fatalf("leader load must survive leader disconnect, got %v", err)
	}
}

// Merged from the growth batch's Coalesce tests: waiters share the leader's
// error and the next call retries instead of pinning the failure.
func TestFlightGroupSharesErrorAndRetriesNextCall(t *testing.T) {
	var group FlightGroup
	want := errors.New("boom")
	release := make(chan struct{})
	var wg sync.WaitGroup
	errs := make([]error, 8)
	for i := range errs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, err, _ := group.Do(context.Background(), "err-key", func(context.Context) (any, error) {
				<-release
				return nil, want
			})
			errs[i] = err
		}(i)
	}
	time.Sleep(50 * time.Millisecond)
	close(release)
	wg.Wait()
	for i, err := range errs {
		if !errors.Is(err, want) {
			t.Fatalf("caller %d err = %v, want shared %v", i, err, want)
		}
	}
	val, err, shared := group.Do(context.Background(), "err-key", func(context.Context) (any, error) { return "ok", nil })
	if err != nil || val != "ok" || shared {
		t.Fatalf("retry = %v, %v, shared=%v", val, err, shared)
	}
}

// A panicking loader must not poison the key: waiters get an error, the
// leader gets an error (not a crash), and the next call loads fresh.
func TestFlightGroupLoaderPanicReleasesKey(t *testing.T) {
	var group FlightGroup
	release := make(chan struct{})
	var wg sync.WaitGroup
	errs := make([]error, 4)
	for i := range errs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, err, _ := group.Do(context.Background(), "panic-key", func(context.Context) (any, error) {
				<-release
				panic("loader exploded")
			})
			errs[i] = err
		}(i)
	}
	time.Sleep(50 * time.Millisecond)
	close(release)
	wg.Wait()
	for i, err := range errs {
		if err == nil {
			t.Fatalf("caller %d must receive the panic as an error", i)
		}
	}
	val, err, shared := group.Do(context.Background(), "panic-key", func(context.Context) (any, error) { return "ok", nil })
	if err != nil || val != "ok" || shared {
		t.Fatalf("post-panic retry = %v, %v, shared=%v", val, err, shared)
	}
}
