package observability

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

func TestHTTPMetricsRecordsCountsLatenciesAndRedactedErrors(t *testing.T) {
	m := NewHTTPMetrics()
	r := chi.NewRouter()
	r.Use(m.Middleware, middleware.Recoverer)
	r.Get("/ok", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	r.Get("/bad", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
	})
	r.Get("/items/{id}/boom", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	})
	r.Get("/panic/{secret}", func(_ http.ResponseWriter, _ *http.Request) {
		panic("boom")
	})

	for _, path := range []string{
		"/ok",
		"/ok",
		"/bad",
		"/items/secret-id-123/boom?token=secret-value",
		"/panic/secret-token-999",
	} {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	}

	snap := m.Snapshot()
	if snap.TotalRequests != 5 || snap.InFlight != 0 || snap.Status2xx != 2 || snap.Status4xx != 1 || snap.Status5xx != 2 {
		t.Fatalf("unexpected status counts: %#v", snap)
	}
	if snap.ErrorRatePercent != 40 {
		t.Fatalf("expected 40%% error rate, got %v", snap.ErrorRatePercent)
	}
	if !snap.RollingWindow || !snap.EphemeralProcessOnly || snap.SampleCount != 5 {
		t.Fatalf("expected rolling/ephemeral metadata, got %#v", snap)
	}
	if len(snap.RecentErrors) != 2 {
		t.Fatalf("expected 2 recent errors, got %#v", snap.RecentErrors)
	}
	if snap.RecentErrors[0].Path != "/panic/{secret}" || snap.RecentErrors[1].Path != "/items/{id}/boom" {
		t.Fatalf("expected chi route patterns without raw ids/query, got %#v", snap.RecentErrors)
	}

	// Verify nearest-rank percentile on small slices
	if got := percentile([]float64{1, 100}, 0.95); got != 100 {
		t.Fatalf("expected nearest-rank P95=100, got %v", got)
	}
}
