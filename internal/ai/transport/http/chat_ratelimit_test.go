package aihttp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Guests are limited per IP. Invalid JSON keeps the paid provider out of the
// test: the limiter runs before the body is decoded.
func TestGuestChatIsRateLimitedPerIP(t *testing.T) {
	h := &Handler{limits: newChatLimits(500)}
	send := func(ip string) int {
		req := httptest.NewRequest(http.MethodPost, "/chat", strings.NewReader("{"))
		req.RemoteAddr = ip
		rec := httptest.NewRecorder()
		h.studentChat(rec, req)
		return rec.Code
	}
	for i := 0; i < 5; i++ {
		if code := send("203.0.113.7:41001"); code != http.StatusBadRequest {
			t.Fatalf("request %d: want 400 (passed limiter), got %d", i+1, code)
		}
	}
	if code := send("203.0.113.7:41001"); code != http.StatusTooManyRequests {
		t.Fatalf("6th request from same IP: want 429, got %d", code)
	}
	if code := send("203.0.113.8:41002"); code != http.StatusBadRequest {
		t.Fatalf("other IP must not be limited, got %d", code)
	}
}

func TestGuestChatDailyCapAcrossPeers(t *testing.T) {
	h := &Handler{limits: newChatLimits(2)}
	for i, addr := range []string{"203.0.113.7:4000", "203.0.113.8:4000", "203.0.113.9:4000"} {
		req := httptest.NewRequest(http.MethodPost, "/chat", strings.NewReader("{"))
		req.RemoteAddr = addr
		rec := httptest.NewRecorder()
		h.studentChat(rec, req)
		want := http.StatusBadRequest
		if i == 2 {
			want = http.StatusTooManyRequests
		}
		if rec.Code != want || (i == 2 && rec.Header().Get("Retry-After") == "") {
			t.Fatalf("request %d: got %d, want %d (last must include Retry-After)", i+1, rec.Code, want)
		}
	}
}
