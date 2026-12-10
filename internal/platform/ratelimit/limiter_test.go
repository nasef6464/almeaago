package ratelimit

import (
	"testing"
	"time"
)

func TestLimiterBlocksAfterLimitAndResets(t *testing.T) {
	l := New(2, time.Minute)
	base := time.Unix(1000, 0)
	l.now = func() time.Time { return base }
	for i := 0; i < 2; i++ {
		if ok, _ := l.Allow("a"); !ok {
			t.Fatalf("event %d should pass", i)
		}
	}
	if ok, wait := l.Allow("a"); ok || wait <= 0 {
		t.Fatalf("third event must be blocked with a wait, got ok=%v wait=%v", ok, wait)
	}
	if ok, _ := l.Allow("b"); !ok {
		t.Fatal("other keys are independent")
	}
	l.now = func() time.Time { return base.Add(61 * time.Second) }
	if ok, _ := l.Allow("a"); !ok {
		t.Fatal("window should reset")
	}
}

func TestReserveDoesNotRefundAnotherWindowOrRefundTwice(t *testing.T) {
	l := New(1, time.Minute)
	base := time.Unix(1000, 0)
	l.now = func() time.Time { return base }
	old, _ := l.Reserve("peer")
	if old == nil {
		t.Fatal("first event was denied")
	}
	if second, _ := l.Reserve("peer"); second != nil {
		t.Fatal("concurrent event must consume admission capacity")
	}
	base = base.Add(time.Minute)
	current, _ := l.Reserve("peer")
	if current == nil {
		t.Fatal("new window must allow a reservation")
	}
	old()
	if ok, _ := l.Allow("peer"); ok {
		t.Fatal("stale refund reopened the new window")
	}
	current()
	next, _ := l.Reserve("peer")
	if next == nil {
		t.Fatal("refund must release the reservation")
	}
	current()
	if ok, _ := l.Allow("peer"); ok {
		t.Fatal("duplicate refund reopened a new reservation")
	}
}
