package observability

import (
	"math"
	"net/http"
	"runtime"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

const (
	latencySampleCap = 512
	recentErrorCap   = 10
)

type ErrorSample struct {
	Method    string    `json:"method"`
	Path      string    `json:"path"`
	Status    int       `json:"status"`
	LatencyMS int64     `json:"latencyMs"`
	At        time.Time `json:"at"`
}

type HTTPSnapshot struct {
	TotalRequests        int64         `json:"totalRequests"`
	InFlight             int64         `json:"inFlight"`
	Status2xx            int64         `json:"status2xx"`
	Status4xx            int64         `json:"status4xx"`
	Status5xx            int64         `json:"status5xx"`
	ErrorRatePercent     float64       `json:"errorRatePercent"`
	AvgMS                float64       `json:"avgMs"`
	P50MS                float64       `json:"p50Ms"`
	P95MS                float64       `json:"p95Ms"`
	P99MS                float64       `json:"p99Ms"`
	SampleCount          int           `json:"sampleCount"`
	RollingWindow        bool          `json:"rollingWindow"`
	EphemeralProcessOnly bool          `json:"ephemeralProcessOnly"`
	RecentErrors         []ErrorSample `json:"recentErrors"`
}

type RuntimeSnapshot struct {
	Goroutines int     `json:"goroutines"`
	AllocMB    float64 `json:"allocMb"`
}

type HTTPMetrics struct {
	startedAt time.Time
	total     atomic.Int64
	inFlight  atomic.Int64
	s2xx      atomic.Int64
	s4xx      atomic.Int64
	s5xx      atomic.Int64

	mu           sync.Mutex
	latenciesMS  []float64
	latencyIndex int
	recentErrors []ErrorSample
}

var DefaultHTTPMetrics = NewHTTPMetrics()

func NewHTTPMetrics() *HTTPMetrics {
	return &HTTPMetrics{
		startedAt:   time.Now().UTC(),
		latenciesMS: make([]float64, 0, latencySampleCap),
	}
}

func (m *HTTPMetrics) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		m.total.Add(1)
		m.inFlight.Add(1)
		defer m.inFlight.Add(-1)

		started := time.Now()
		ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(ww, r)

		status := ww.Status()
		if status == 0 {
			status = http.StatusOK
		}
		latencyMS := float64(time.Since(started).Microseconds()) / 1000.0
		switch {
		case status >= 500:
			m.s5xx.Add(1)
		case status >= 400:
			m.s4xx.Add(1)
		case status >= 200 && status < 300:
			m.s2xx.Add(1)
		}

		m.mu.Lock()
		if len(m.latenciesMS) < latencySampleCap {
			m.latenciesMS = append(m.latenciesMS, latencyMS)
		} else {
			m.latenciesMS[m.latencyIndex%latencySampleCap] = latencyMS
			m.latencyIndex++
		}
		if status >= 500 {
			routePath := "(unmatched)"
			if rctx := chi.RouteContext(r.Context()); rctx != nil {
				if pattern := strings.TrimSpace(rctx.RoutePattern()); pattern != "" {
					routePath = pattern
				}
			}
			if len(routePath) > 120 {
				routePath = routePath[:120]
			}
			m.recentErrors = append(m.recentErrors, ErrorSample{
				Method:    r.Method,
				Path:      routePath,
				Status:    status,
				LatencyMS: int64(latencyMS),
				At:        time.Now().UTC(),
			})
			if len(m.recentErrors) > recentErrorCap {
				m.recentErrors = m.recentErrors[len(m.recentErrors)-recentErrorCap:]
			}
		}
		m.mu.Unlock()
	})
}

func (m *HTTPMetrics) UptimeSeconds() int64 {
	return int64(time.Since(m.startedAt).Seconds())
}

func (m *HTTPMetrics) Snapshot() HTTPSnapshot {
	total := m.total.Load()
	inFlight := m.inFlight.Load()
	s5xx := m.s5xx.Load()
	completed := total - inFlight
	if completed < 0 {
		completed = 0
	}
	var errRate float64
	if completed > 0 {
		errRate = float64(int(float64(s5xx)*10000/float64(completed))) / 100
	}

	m.mu.Lock()
	samples := append([]float64(nil), m.latenciesMS...)
	errs := make([]ErrorSample, len(m.recentErrors))
	for i := range m.recentErrors {
		errs[i] = m.recentErrors[len(m.recentErrors)-1-i]
	}
	m.mu.Unlock()

	var avg, p50, p95, p99 float64
	if len(samples) > 0 {
		sum := 0.0
		for _, v := range samples {
			sum += v
		}
		avg = round2(sum / float64(len(samples)))
		sort.Float64s(samples)
		p50 = round2(percentile(samples, 0.50))
		p95 = round2(percentile(samples, 0.95))
		p99 = round2(percentile(samples, 0.99))
	}

	return HTTPSnapshot{
		TotalRequests:        total,
		InFlight:             inFlight,
		Status2xx:            m.s2xx.Load(),
		Status4xx:            m.s4xx.Load(),
		Status5xx:            s5xx,
		ErrorRatePercent:     errRate,
		AvgMS:                avg,
		P50MS:                p50,
		P95MS:                p95,
		P99MS:                p99,
		SampleCount:          len(samples),
		RollingWindow:        true,
		EphemeralProcessOnly: true,
		RecentErrors:         errs,
	}
}

func CurrentRuntimeSnapshot() RuntimeSnapshot {
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	return RuntimeSnapshot{
		Goroutines: runtime.NumGoroutine(),
		AllocMB:    round2(float64(mem.Alloc) / (1024 * 1024)),
	}
}

func percentile(sorted []float64, p float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	idx := int(math.Ceil(p*float64(len(sorted)))) - 1
	if idx < 0 {
		idx = 0
	}
	if idx >= len(sorted) {
		idx = len(sorted) - 1
	}
	return sorted[idx]
}

func round2(v float64) float64 {
	return float64(int(v*100+0.5)) / 100
}
