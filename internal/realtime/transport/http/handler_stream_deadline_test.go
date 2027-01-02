package realtimehttp

import (
	"context"
	"testing"
	"time"
)

// Every Redis call on the stream loop must carry a deadline; previously
// Touch/Refresh/Remove/Publish ran on the unbounded socket context, so a
// hung Redis stalled ping/pong and event writes for the whole session.
func TestBoundedStreamCtxCarriesDeadline(t *testing.T) {
	ctx, cancel := boundedStreamCtx(context.Background())
	defer cancel()
	deadline, ok := ctx.Deadline()
	if !ok {
		t.Fatal("stream presence context must carry a deadline")
	}
	if remaining := time.Until(deadline); remaining <= 0 || remaining > streamPresenceTimeout {
		t.Fatalf("deadline remaining=%s, want within %s", remaining, streamPresenceTimeout)
	}
}

// Presence entries live 45s in Redis (redisbus presenceTTL). One full
// heartbeat cycle (interval + refresh cap + ping cap) must finish well
// inside that TTL or live students would flicker out of the count.
func TestStreamHeartbeatFitsPresenceTTL(t *testing.T) {
	const presenceTTL = 45 * time.Second
	cycle := streamPingInterval + streamPresenceTimeout + streamPingTimeout
	if cycle >= presenceTTL {
		t.Fatalf("heartbeat cycle %s must stay below presence TTL %s", cycle, presenceTTL)
	}
	if streamWriteTimeout <= 0 || streamPingTimeout <= 0 {
		t.Fatal("write and ping timeouts must be positive")
	}
}
