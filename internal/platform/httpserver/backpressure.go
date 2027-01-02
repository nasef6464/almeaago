package httpserver

import (
	"context"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

// Backpressure bounds how many requests execute handlers concurrently and how
// long one request may run. Without it, a slow database (pool exhaustion,
// lock waits) queues unbounded goroutines behind the pool: memory grows,
// every request eventually times out at the client, and the API cannot shed
// load or recover. With it, excess requests wait briefly and then fail fast
// with an honest 503 + Retry-After, and a request context deadline cancels
// pool waits and queries instead of hanging past the write timeout.
//
// Long-lived streams (SSE notifications, classroom websocket) and health
// checks are exempt from both bounds; AI requests are exempt from the
// deadline because the provider chain has its own timeout below the server
// write timeout.
//
// AI requests additionally take a slot from a smaller AI-only semaphore
// before the global one. They hold slots for provider latency (seconds,
// not milliseconds), so without a sub-cap a burst of AI calls could occupy
// every global slot and starve ordinary API traffic. The AI cap is inside
// the global cap (both slots are held), so total concurrency and memory
// stay bounded by the global limit while at least
// global-minus-AI slots always remain for non-AI requests.
const (
	defaultMaxConcurrentRequests   = 256
	defaultMaxConcurrentAIRequests = 32
	requestQueueWait               = 3 * time.Second
	requestDeadline                = 25 * time.Second
)

func envConcurrencyCap(name string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		return fallback
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 || value > 10000 {
		return fallback
	}
	return value
}

func maxConcurrentRequests() int {
	return envConcurrencyCap("API_MAX_CONCURRENT_REQUESTS", defaultMaxConcurrentRequests)
}

func maxConcurrentAIRequests() int {
	return envConcurrencyCap("API_MAX_CONCURRENT_AI_REQUESTS", defaultMaxConcurrentAIRequests)
}

func isAIRequest(path string) bool {
	return strings.HasPrefix(path, "/api/v1/ai")
}

func backpressureExempt(path string) bool {
	return strings.HasPrefix(path, "/health/") || strings.HasSuffix(path, "/stream")
}

// acquireSlot waits up to the shared queue deadline for a semaphore slot.
// It reports false when the request must be shed (503) or the client went
// away; the caller distinguishes via the request context.
func acquireSlot(r *http.Request, sem chan struct{}, deadline time.Time) bool {
	timer := time.NewTimer(time.Until(deadline))
	defer timer.Stop()
	select {
	case sem <- struct{}{}:
		return true
	case <-timer.C:
		return false
	case <-r.Context().Done():
		return false
	}
}

func backpressure() func(http.Handler) http.Handler {
	sem := make(chan struct{}, maxConcurrentRequests())
	aiSem := make(chan struct{}, maxConcurrentAIRequests())
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if backpressureExempt(r.URL.Path) {
				next.ServeHTTP(w, r)
				return
			}
			// One queue budget across both acquisitions: an AI request
			// takes its AI slot first (so AI waiters never hold global
			// slots), then a global slot, within the same wait window.
			deadline := time.Now().Add(requestQueueWait)
			ai := isAIRequest(r.URL.Path)
			if ai {
				if !acquireSlot(r, aiSem, deadline) {
					shedBusy(w, r)
					return
				}
				defer func() { <-aiSem }()
			}
			if !acquireSlot(r, sem, deadline) {
				shedBusy(w, r)
				return
			}
			defer func() { <-sem }()

			if ai {
				next.ServeHTTP(w, r)
				return
			}
			ctx, cancel := context.WithTimeout(r.Context(), requestDeadline)
			defer cancel()
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func shedBusy(w http.ResponseWriter, r *http.Request) {
	if r.Context().Err() != nil {
		return
	}
	w.Header().Set("Retry-After", "2")
	writeJSON(w, http.StatusServiceUnavailable, map[string]any{
		"error": "server busy, retry shortly",
	})
}
