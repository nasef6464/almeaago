package realtimehttp

import (
	"context"
	"errors"
	"testing"
	"time"
)

// Re-authorization on the stream loop: bounded context, short reuse
// window per user+session, and failure invalidates the cached grant so
// the next attempt re-verifies instead of riding a stale success.
func TestStreamAuthCacheBoundsAndInvalidates(t *testing.T) {
	now := time.Unix(1_700_000_000, 0)
	cache := newStreamAuthCache()
	cache.now = func() time.Time { return now }

	calls := 0
	var sawDeadline bool
	ok := func(ctx context.Context) error {
		calls++
		_, sawDeadline = ctx.Deadline()
		return nil
	}
	for i := 0; i < 5; i++ {
		if err := cache.authorize(context.Background(), "user-1", "session-1", ok); err != nil {
			t.Fatal(err)
		}
	}
	if calls != 1 {
		t.Fatalf("burst within TTL must check once, got %d calls", calls)
	}
	if !sawDeadline {
		t.Fatal("authorization check context must carry a deadline")
	}

	// A different user or session never reuses the grant.
	if err := cache.authorize(context.Background(), "user-2", "session-1", ok); err != nil {
		t.Fatal(err)
	}
	if err := cache.authorize(context.Background(), "user-2", "session-2", ok); err != nil {
		t.Fatal(err)
	}
	if calls != 3 {
		t.Fatalf("key change must re-check, got %d calls", calls)
	}

	// After the TTL the grant is stale and re-verified (revocation window).
	now = now.Add(streamAuthCacheTTL + time.Millisecond)
	if err := cache.authorize(context.Background(), "user-2", "session-2", ok); err != nil {
		t.Fatal(err)
	}
	if calls != 4 {
		t.Fatalf("expired grant must re-check, got %d calls", calls)
	}

	// Failure invalidates: the next attempt checks again immediately,
	// even inside what would have been the TTL window.
	now = now.Add(streamAuthCacheTTL + time.Millisecond)
	denied := func(context.Context) error { calls++; return errors.New("revoked") }
	if err := cache.authorize(context.Background(), "user-2", "session-2", denied); err == nil {
		t.Fatal("revoked scope must fail")
	}
	if err := cache.authorize(context.Background(), "user-2", "session-2", ok); err != nil {
		t.Fatal(err)
	}
	if calls != 6 {
		t.Fatalf("failure must invalidate cache, got %d calls", calls)
	}
	if streamAuthCacheTTL > 5*time.Second || streamAuthTimeout <= 0 {
		t.Fatalf("revocation window must stay short: ttl=%s timeout=%s", streamAuthCacheTTL, streamAuthTimeout)
	}
}
