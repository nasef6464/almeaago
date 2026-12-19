package identityhttp

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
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

func TestFailedLoginBudgetIsolatesAccountAndPeer(t *testing.T) {
	limit := newFailedLoginLimit()
	h := limit.wrap(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil || len(body) == 0 {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusUnauthorized)
	})
	handler := ratelimit.PreservePeerWithPolicy(ratelimit.ProxyPolicy{})(h)
	send := func(email, peer string) int {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", strings.NewReader(fmt.Sprintf(`{"email":%q}`, email)))
		r.RemoteAddr = peer
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w.Code
	}
	const peer = "203.0.113.5:3300"
	for i := 1; i <= 30; i++ {
		if got := send("victim@example.com", peer); got != http.StatusUnauthorized {
			t.Fatalf("victim attempt %d: got %d", i, got)
		}
	}
	if got := send("victim@example.com", peer); got != http.StatusTooManyRequests {
		t.Fatalf("same account+IP must be limited after 30 failures: got %d", got)
	}
	if got := send("other@example.com", peer); got != http.StatusUnauthorized {
		t.Fatalf("another account on the same shared IP must not be locked out: got %d", got)
	}
	if got := send("victim@example.com", "203.0.113.6:3300"); got != http.StatusUnauthorized {
		t.Fatalf("same account from a different network must not share the counter: got %d", got)
	}
}

func TestUntrustedForwardedForCannotResetFailedLoginBudget(t *testing.T) {
	limit := newFailedLoginLimit()
	h := limit.wrap(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusUnauthorized) })
	handler := ratelimit.PreservePeer(middleware.RealIP(h))
	for i := 1; i <= 30; i++ {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		r.RemoteAddr = "203.0.113.5:3300"
		r.Header.Set("X-Forwarded-For", fmt.Sprintf("192.0.2.%d", i))
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d: got %d", i, w.Code)
		}
	}
	r := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	r.RemoteAddr = "203.0.113.5:3300"
	r.Header.Set("X-Forwarded-For", "198.51.100.99")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	if w.Code != http.StatusTooManyRequests {
		t.Fatalf("an untrusted forwarded-for spoof must not bypass the limit: got %d", w.Code)
	}
}
