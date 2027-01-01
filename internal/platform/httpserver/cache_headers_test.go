package httpserver

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// A handler that forgets Cache-Control must not produce a heuristically
// cacheable authenticated response.
func TestDefaultCacheControlIsPrivateNoStore(t *testing.T) {
	probe := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
	})
	server := New(":0", Dependencies{Logger: quietTestLogger(), Identity: probe})

	for _, path := range []string{"/health/live", "/api/v1/auth/probe"} {
		recorder := httptest.NewRecorder()
		server.Handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		if got := recorder.Header().Get("Cache-Control"); got != "private, no-store" {
			t.Fatalf("%s Cache-Control = %q, want private, no-store", path, got)
		}
	}
}

// Handlers that explicitly opt into public caching (or SSE no-cache) keep
// their own header: the default must not clobber an explicit Set.
func TestExplicitCacheControlOverridesDefault(t *testing.T) {
	probe := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=30, s-maxage=60")
		w.WriteHeader(http.StatusOK)
	})
	server := New(":0", Dependencies{Logger: quietTestLogger(), Identity: probe})

	recorder := httptest.NewRecorder()
	server.Handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/auth/probe", nil))
	if got := recorder.Header().Get("Cache-Control"); got != "public, max-age=30, s-maxage=60" {
		t.Fatalf("explicit Cache-Control = %q, want public value preserved", got)
	}
}

// Readiness without a database pool reports not_ready instead of panicking.
func TestReadyWithoutDatabaseIsNotReady(t *testing.T) {
	server := New(":0", Dependencies{Logger: quietTestLogger()})
	recorder := httptest.NewRecorder()
	server.Handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/health/ready", nil))
	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("ready status = %d, want 503", recorder.Code)
	}
}

func TestServerBoundsHeaderBytes(t *testing.T) {
	server := New(":0", Dependencies{Logger: quietTestLogger()})
	if server.MaxHeaderBytes != 64<<10 {
		t.Fatalf("MaxHeaderBytes = %d, want %d", server.MaxHeaderBytes, 64<<10)
	}
}
