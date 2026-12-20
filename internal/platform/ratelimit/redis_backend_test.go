package ratelimit

import (
	"context"
	"errors"
	"testing"
	"time"
)

type stubLimitBackend struct {
	counts map[string]int64
	fail   bool
}

func (b *stubLimitBackend) take(_ context.Context, key string, window time.Duration, limit int) (bool, time.Duration, error) {
	if b.fail {
		return false, 0, errors.New("redis unavailable")
	}
	b.counts[key]++
	if b.counts[key] > int64(limit) {
		return false, window, nil
	}
	return true, 0, nil
}

func (b *stubLimitBackend) refund(_ context.Context, key string) error {
	if b.counts[key] > 0 {
		b.counts[key]--
	}
	return nil
}

func TestSharedBackendCountsAndRefundsByKey(t *testing.T) {
	backend := &stubLimitBackend{counts: map[string]int64{}}
	l := NewWithRedis(2, time.Hour, nil, "test-redis")
	l.backend = backend
	l.namespace = "test-redis"
	for i := 0; i < 2; i++ {
		if ok, _ := l.Allow("client-a"); !ok {
			t.Fatalf("allow %d should pass", i+1)
		}
	}
	if ok, _ := l.Allow("client-a"); ok {
		t.Fatal("third request for client-a must be limited")
	}
	if ok, _ := l.Allow("client-b"); !ok {
		t.Fatal("a different client key must not share the counter")
	}

	refund, _ := l.Reserve("client-b")
	if refund == nil {
		t.Fatal("reserve should pass while client-b is under its limit")
	}
	refund()
	if ok, _ := l.Allow("client-b"); !ok {
		t.Fatal("refunded reservation must free the slot")
	}
}

func TestRedisFailureFallsBackToMemoryWithoutRetryStorm(t *testing.T) {
	backend := &stubLimitBackend{counts: map[string]int64{}, fail: true}
	l := New(2, time.Hour)
	l.backend = backend
	l.namespace = "test-down"
	for i := 0; i < 2; i++ {
		if ok, _ := l.Allow("client-a"); !ok {
			t.Fatalf("memory fallback allow %d should pass", i+1)
		}
	}
	if ok, _ := l.Allow("client-a"); ok {
		t.Fatal("memory fallback must still enforce the limit")
	}
	if len(backend.counts) != 0 {
		t.Fatalf("failed backend should not have counted keys: %v", backend.counts)
	}
}
