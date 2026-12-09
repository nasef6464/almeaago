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
