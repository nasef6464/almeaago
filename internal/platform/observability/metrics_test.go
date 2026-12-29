package observability

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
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

func TestErrorTriageBoundedAndRedacted(t *testing.T) {
	m := NewHTTPMetrics()
	r := chi.NewRouter()
	r.Use(m.Middleware)
	r.Get("/ok", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) })
	r.Get("/items/{id}", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) })
	r.Get("/limited/{id}", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(429) })
	for i := 0; i < 20; i++ {
		r.Get(fmt.Sprintf("/client/%d/{id}", i), func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(400) })
	}
	request := func(method, path string) { r.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(method, path, nil)) }
	if e := m.Snapshot().ErrorTriage; e.SampleCount != 0 || e.OldestAt != nil || len(e.Groups) != 0 {
		t.Fatalf("empty %+v", e)
	}
	var wg sync.WaitGroup
	for i := 0; i < 1000; i++ {
		wg.Add(1)
		go func(i int) { defer wg.Done(); request("GET", fmt.Sprintf("/items/secret-%d?token=private", i)) }(i)
	}
	wg.Wait()
	e := m.Snapshot().ErrorTriage
	if e.SampleCount != latencySampleCap || e.ServerResponses != latencySampleCap || len(e.Groups) != 1 || e.Groups[0].Path != "/items/{id}" || e.Groups[0].Count != latencySampleCap {
		t.Fatalf("bounded aggregation %+v", e)
	}
	for i := 0; i < latencySampleCap; i++ {
		request("GET", "/ok")
	}
	request("CUSTOM_PRIVATE_METHOD", "/unmatched/private-data?key=secret")
	unmatched := m.Snapshot().ErrorTriage.Groups
	if len(unmatched) != 1 || unmatched[0].Method != "(other)" || unmatched[0].Path != "(unmatched)" {
		t.Fatalf("unmatched request must be redacted: %+v", unmatched)
	}
	for i := 0; i < 20; i++ {
		request("GET", fmt.Sprintf("/client/%d/private-id", i))
	}
	request("GET", "/limited/secret")
	request("GET", "/items/secret")
	e = m.Snapshot().ErrorTriage
	if e.ServerResponses != 1 || e.RateLimitedResponses != 1 || e.ClientResponses != 21 || e.OmittedGroups != 16 || len(e.Groups) != 7 {
		t.Fatalf("category cap %+v", e)
	}
	if e.Groups[0].Status != 503 || e.Groups[1].Status != 429 || e.OldestAt == nil || e.NewestAt == nil || e.OldestAt.After(*e.NewestAt) {
		t.Fatalf("ordering/timestamps %+v", e)
	}
	if got := safeMethod("CUSTOM_PRIVATE_METHOD"); got != "(other)" {
		t.Fatalf("unsafe method %q", got)
	}
}
