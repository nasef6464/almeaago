package identityhttp

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/nasef6464/almeaago/internal/platform/ratelimit"
)

func TestFailedPasswordBudgetSharesRoutesAndIgnoresUntrustedHeaders(t *testing.T) {
	limit := newFailedLoginLimit()
	h := http.NewServeMux()
	h.HandleFunc("/api/v1/auth/login", limit.wrap(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))
	h.HandleFunc("/api/v1/auth/login/phone-password", limit.wrap(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))
	h.HandleFunc("/api/v1/auth/login/national-id", limit.wrap(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	handler := ratelimit.PreservePeer(middleware.RealIP(h))
	send := func(path, peer string, n int) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login"+path, nil)
		r.RemoteAddr = peer
		r.Header.Set("X-Forwarded-For", fmt.Sprintf("192.0.2.%d", n))
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	const peer = "203.0.113.5:3300"
	for i := 1; i <= 35; i++ {
		if got := send("/national-id", peer, i).Code; got != 200 {
			t.Fatalf("successful requests must not fill the window: got %d", got)
		}
	}
	for i := 1; i <= 30; i++ {
		path := ""
		if i%2 != 0 {
			path = "/phone-password"
		}
		if got := send(path, peer, i).Code; got != 401 {
			t.Fatalf("failure %d: got %d", i, got)
		}
	}
	w := send("", peer, 42)
	if w.Code != 429 || w.Header().Get("Retry-After") == "" {
		t.Fatalf("31st request should fail before auth with Retry-After: %d", w.Code)
	}
	if got := send("", "203.0.113.6:3300", 42).Code; got != 401 {
		t.Fatalf("independent peer must not share the budget: got %d", got)
	}
}
