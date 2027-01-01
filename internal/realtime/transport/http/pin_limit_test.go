package realtimehttp

import (
	"net/http/httptest"
	"testing"
)

func TestPINJoinLimitBoundsFailedAttemptsPerAccount(t *testing.T) {
	limit := newPINJoinLimit()
	req := httptest.NewRequest("POST", "/join-by-pin", nil)
	req.RemoteAddr = "203.0.113.10:1234"
	for i := 0; i < 10; i++ {
		refund, _ := limit.reserve(req, "student-1")
		if refund == nil {
			t.Fatalf("attempt %d must be allowed", i+1)
		}
		// No refund: the attempt failed.
	}
	if refund, wait := limit.reserve(req, "student-1"); refund != nil || wait <= 0 {
		t.Fatalf("11th failed attempt must be limited, refund=%v wait=%v", refund != nil, wait)
	}
	// Another account from the same school NAT address is not locked out.
	if refund, _ := limit.reserve(req, "student-2"); refund == nil {
		t.Fatal("different account must keep its own budget")
	}
}

func TestPINJoinLimitRefundsSuccessfulJoins(t *testing.T) {
	limit := newPINJoinLimit()
	req := httptest.NewRequest("POST", "/join-by-pin", nil)
	req.RemoteAddr = "203.0.113.11:1234"
	for i := 0; i < 25; i++ {
		refund, _ := limit.reserve(req, "student-1")
		if refund == nil {
			t.Fatalf("successful join %d must not consume the failure budget", i+1)
		}
		refund()
	}
}
