package ratelimit

import (
	"github.com/go-chi/chi/v5/middleware"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPeerIsRetainedAcrossRealIP(t *testing.T) {
	h := PreservePeer(middleware.RealIP(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		if got := PeerIP(r); got != "203.0.113.9" {
			t.Fatalf("peer = %q", got)
		}
	})))
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/chat", nil)
	req.RemoteAddr = "203.0.113.9:32109"
	req.Header.Set("X-Forwarded-For", "198.51.100.6")
	h.ServeHTTP(httptest.NewRecorder(), req)
}
