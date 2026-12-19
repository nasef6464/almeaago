package httpserver

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5/middleware"
)

func quietTestLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestRequestIDResponseHeaderMatchesContext(t *testing.T) {
	for _, tc := range []struct {
		name     string
		incoming string
	}{
		{name: "generated request id", incoming: ""},
		{name: "client supplied request id", incoming: "client-request-id-123"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var contextID string
			probe := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				contextID = middleware.GetReqID(r.Context())
				w.WriteHeader(http.StatusOK)
			})
			server := New(":0", Dependencies{Logger: quietTestLogger(), Identity: probe})

			req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/request-id-probe", nil)
			if tc.incoming != "" {
				req.Header.Set("X-Request-Id", tc.incoming)
			}
			recorder := httptest.NewRecorder()
			server.Handler.ServeHTTP(recorder, req)

			if recorder.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200", recorder.Code)
			}
			if contextID == "" {
				t.Fatal("request ID middleware did not populate the request context")
			}
			if got := recorder.Header().Get("X-Request-Id"); got != contextID {
				t.Fatalf("response X-Request-Id = %q, want the context request ID %q", got, contextID)
			}
			if tc.incoming != "" && contextID != tc.incoming {
				t.Fatalf("context request ID = %q, want incoming %q", contextID, tc.incoming)
			}
		})
	}
}

// Responses produced by middleware before the route runs (such as a CORS
// preflight) must still carry the request ID header.
func TestRequestIDResponseHeaderIsSetOnEarlyMiddlewareResponses(t *testing.T) {
	server := New(":0", Dependencies{Logger: quietTestLogger(), AllowedOrigins: "https://almeaa.example"})
	for _, tc := range []struct {
		name   string
		origin string
		want   int
	}{
		{name: "allowed preflight", origin: "https://almeaa.example", want: http.StatusNoContent},
		{name: "blocked preflight", origin: "https://evil.example", want: http.StatusForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodOptions, "/api/v1/courses", nil)
			req.Header.Set("Origin", tc.origin)
			req.Header.Set("X-Request-Id", "preflight-request-id")
			recorder := httptest.NewRecorder()
			server.Handler.ServeHTTP(recorder, req)

			if recorder.Code != tc.want {
				t.Fatalf("status = %d, want %d", recorder.Code, tc.want)
			}
			if got := recorder.Header().Get("X-Request-Id"); got != "preflight-request-id" {
				t.Fatalf("response X-Request-Id = %q, want %q", got, "preflight-request-id")
			}
		})
	}
}

func TestServerKeepsThirtySecondWriteTimeout(t *testing.T) {
	server := New(":0", Dependencies{Logger: quietTestLogger()})
	if server.WriteTimeout != 30*time.Second {
		t.Fatalf("server WriteTimeout = %s, want 30s for ordinary routes", server.WriteTimeout)
	}
}
