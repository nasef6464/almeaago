package cache

import (
	"context"
	"fmt"
	"sync"
	"time"
)

// FlightGroup coalesces concurrent cache-miss loads for the same key
// (singleflight): when a hot key expires, one caller runs the loader and
// every concurrent caller waits for that result instead of stampeding the
// database with identical queries. It is process-local; Redis still bounds
// cross-instance duplication to one load per instance per expiry.
type FlightGroup struct {
	mu    sync.Mutex
	calls map[string]*flightCall
}

type flightCall struct {
	done chan struct{}
	val  any
	err  error
}

// flightLoadTimeout bounds a coalesced load. The loader runs on a context
// detached from the leader's cancellation so one client disconnecting does
// not fail every waiter sharing the result.
const flightLoadTimeout = 15 * time.Second

// Do runs load once per key among concurrent callers. shared reports whether
// the result came from another caller's load. A waiter whose own context is
// cancelled stops waiting and returns ctx.Err(); the load continues for the
// remaining waiters.
func (g *FlightGroup) Do(ctx context.Context, key string, load func(context.Context) (any, error)) (val any, err error, shared bool) {
	g.mu.Lock()
	if g.calls == nil {
		g.calls = map[string]*flightCall{}
	}
	if call, ok := g.calls[key]; ok {
		g.mu.Unlock()
		select {
		case <-call.done:
			return call.val, call.err, true
		case <-ctx.Done():
			return nil, ctx.Err(), true
		}
	}
	call := &flightCall{done: make(chan struct{})}
	g.calls[key] = call
	g.mu.Unlock()

	loadCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), flightLoadTimeout)
	call.val, call.err = runFlightLoad(loadCtx, load)
	cancel()

	g.mu.Lock()
	delete(g.calls, key)
	g.mu.Unlock()
	close(call.done)
	return call.val, call.err, false
}

// runFlightLoad converts a loader panic into an error. Without this the
// panic propagates through the leader, the key stays in the map forever,
// and every later caller for that key waits on a call that never
// completes (key poisoning) — one bad load would wedge the cache entry
// until process restart.
func runFlightLoad(ctx context.Context, load func(context.Context) (any, error)) (val any, err error) {
	defer func() {
		if recovered := recover(); recovered != nil {
			val = nil
			err = fmt.Errorf("cache flight loader panicked: %v", recovered)
		}
	}()
	return load(ctx)
}
