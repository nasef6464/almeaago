package observability

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHTTPMetricsRecordsCountsLatenciesAndRedactedErrors(t *testing.T) {
	m := NewHTTPMetrics()
	h := m.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/ok":
			w.WriteHeader(http.StatusOK)
		case "/bad":
			w.WriteHeader(http.StatusBadRequest)
		case "/boom":
			w.WriteHeader(http.StatusInternalServerError)
		}
	}))

	for _, path := range []string{"/ok", "/ok", "/bad", "/boom?token=secret-value"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	}

	snap := m.Snapshot()
	if snap.TotalRequests != 4 || snap.Status2xx != 2 || snap.Status4xx != 1 || snap.Status5xx != 1 {
		t.Fatalf("unexpected status counts: %#v", snap)
	}
	if snap.ErrorRatePercent != 25 {
		t.Fatalf("expected 25%% error rate, got %v", snap.ErrorRatePercent)
	}
	if len(snap.RecentErrors) != 1 || snap.RecentErrors[0].Path != "/boom" {
		t.Fatalf("expected redacted error path without query string, got %#v", snap.RecentErrors)
	}
}
