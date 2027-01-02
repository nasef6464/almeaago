package httpserver

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestBackpressureShedsLoadWith503WhenSaturated(t *testing.T) {
	t.Setenv("API_MAX_CONCURRENT_REQUESTS", "1")
	release := make(chan struct{})
	entered := make(chan struct{}, 1)
	handler := backpressure()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		entered <- struct{}{}
		<-release
		w.WriteHeader(http.StatusOK)
	}))

	done := make(chan struct{})
	go func() {
		defer close(done)
		handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/api/v1/questions", nil))
	}()
	<-entered

	// Second request queues; it must be shed with 503 after the queue wait
	// rather than hang. Shorten the wait via a saturated semaphore and a
	// client that stays connected: use the real wait but bound the test.
	rec := httptest.NewRecorder()
	start := time.Now()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/questions", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", rec.Code)
	}
	if rec.Header().Get("Retry-After") == "" {
		t.Fatal("missing Retry-After header")
	}
	if elapsed := time.Since(start); elapsed < requestQueueWait {
		t.Fatalf("shed after %v, before queue wait %v", elapsed, requestQueueWait)
	}
	close(release)
	<-done
}

func TestBackpressureExemptsStreamsAndHealth(t *testing.T) {
	t.Setenv("API_MAX_CONCURRENT_REQUESTS", "1")
	release := make(chan struct{})
	entered := make(chan struct{}, 1)
	handler := backpressure()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v1/questions" {
			entered <- struct{}{}
			<-release
		}
		w.WriteHeader(http.StatusOK)
	}))
	done := make(chan struct{})
	go func() {
		defer close(done)
		handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/api/v1/questions", nil))
	}()
	<-entered
	for _, path := range []string{"/health/live", "/api/v1/notifications/stream", "/api/v1/classroom/sessions/abc/stream"} {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("%s status = %d, want 200", path, rec.Code)
		}
	}
	close(release)
	<-done
}

// AI requests hold slots for provider latency; they get their own smaller
// cap inside the global one so a burst of AI cannot starve the rest of
// the API.
func TestBackpressureCapsAISeparatelyFromAPI(t *testing.T) {
	t.Setenv("API_MAX_CONCURRENT_REQUESTS", "4")
	t.Setenv("API_MAX_CONCURRENT_AI_REQUESTS", "1")
	release := make(chan struct{})
	entered := make(chan struct{}, 1)
	handler := backpressure()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v1/ai/chat" {
			select {
			case entered <- struct{}{}:
			default:
			}
			<-release
		}
		w.WriteHeader(http.StatusOK)
	}))
	done := make(chan struct{})
	go func() {
		defer close(done)
		handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/api/v1/ai/chat", nil))
	}()
	<-entered
	// Non-AI traffic still flows while the single AI slot is held.
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/questions", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("non-AI status = %d, want 200 while AI slot held", rec.Code)
	}
	// A second AI request is shed with 503 after the queue wait.
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/ai/chat", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("second AI status = %d, want 503", rec.Code)
	}
	if rec.Header().Get("Retry-After") == "" {
		t.Fatal("missing Retry-After header")
	}
	close(release)
	<-done
}
