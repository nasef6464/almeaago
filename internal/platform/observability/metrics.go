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
	latencySampleCap        = 512
	recentErrorCap          = 10
	triageGroupsPerCategory = 5
)

type ErrorSample struct {
	Method    string    `json:"method"`
	Path      string    `json:"path"`
	Status    int       `json:"status"`
	LatencyMS int64     `json:"latencyMs"`
	At        time.Time `json:"at"`
}

// ErrorTriage is an in-memory sample of the last completed requests; it is
// neither incident history nor proof of the cause of a response status.
type ErrorGroup struct {
	Method   string    `json:"method"`
	Path     string    `json:"path"`
	Status   int       `json:"status"`
	Count    int       `json:"count"`
	LatestAt time.Time `json:"latestAt"`
}
type ErrorTriage struct {
	SampleCount          int          `json:"sampleCount"`
	Capacity             int          `json:"capacity"`
	OldestAt             *time.Time   `json:"oldestAt"`
	NewestAt             *time.Time   `json:"newestAt"`
	ClientResponses      int          `json:"clientResponses"`
	RateLimitedResponses int          `json:"rateLimitedResponses"`
	ServerResponses      int          `json:"serverResponses"`
	OmittedGroups        int          `json:"omittedGroups"`
	Groups               []ErrorGroup `json:"groups"`
}
type triageSample struct {
	at           time.Time
	method, path string
	status       int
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
	ErrorTriage          ErrorTriage   `json:"errorTriage"`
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
	triage       [latencySampleCap]triageSample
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

		sample := triageSample{}
		if status >= 400 && status <= 599 {
			sample.method, sample.path, sample.status = safeMethod(r.Method), canonicalRoute(r), status
		}
		m.mu.Lock()
		// Timestamp inside the lock gives the ring true completion ordering under concurrency.
		sample.at = time.Now().UTC()
		if len(m.latenciesMS) < latencySampleCap {
			m.triage[len(m.latenciesMS)] = sample
			m.latenciesMS = append(m.latenciesMS, latencyMS)
		} else {
			index := m.latencyIndex % latencySampleCap
			m.triage[index] = sample
			m.latenciesMS[index] = latencyMS
			m.latencyIndex++
		}
		if status >= 500 {
			m.recentErrors = append(m.recentErrors, ErrorSample{
				Method: safeMethod(r.Method), Path: canonicalRoute(r), Status: status,
				LatencyMS: int64(latencyMS), At: sample.at,
			})
			if len(m.recentErrors) > recentErrorCap {
				m.recentErrors = m.recentErrors[len(m.recentErrors)-recentErrorCap:]
			}
		}
		m.mu.Unlock()
	})
}

func safeMethod(method string) string {
	switch method {
	case http.MethodGet, http.MethodHead, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete, http.MethodOptions, http.MethodConnect, http.MethodTrace:
		return method
	default:
		return "(other)"
	}
}

func canonicalRoute(r *http.Request) string {
	if ctx := chi.RouteContext(r.Context()); ctx != nil {
		if pattern := strings.TrimSpace(ctx.RoutePattern()); pattern != "" && len(pattern) <= 120 {
			return pattern
		}
	}
	return "(unmatched)"
}

func category(status int) int {
	if status >= 500 {
		return 0
	}
	if status == http.StatusTooManyRequests {
		return 1
	}
	return 2
}

func errorTriage(samples []triageSample) ErrorTriage {
	out := ErrorTriage{SampleCount: len(samples), Capacity: latencySampleCap, Groups: []ErrorGroup{}}
	type key struct {
		method, path string
		status       int
	}
	grouped := make(map[key]ErrorGroup)
	for _, sample := range samples {
		if out.OldestAt == nil || sample.at.Before(*out.OldestAt) {
			t := sample.at
			out.OldestAt = &t
		}
		if out.NewestAt == nil || sample.at.After(*out.NewestAt) {
			t := sample.at
			out.NewestAt = &t
		}
		if sample.status == 0 {
			continue
		}
		switch category(sample.status) {
		case 0:
			out.ServerResponses++
		case 1:
			out.RateLimitedResponses++
		default:
			out.ClientResponses++
		}
		k := key{sample.method, sample.path, sample.status}
		g := grouped[k]
		g.Method, g.Path, g.Status = k.method, k.path, k.status
		g.Count++
		if sample.at.After(g.LatestAt) {
			g.LatestAt = sample.at
		}
		grouped[k] = g
	}
	groups := make([]ErrorGroup, 0, len(grouped))
	for _, g := range grouped {
		groups = append(groups, g)
	}
	sort.Slice(groups, func(i, j int) bool {
		a, b := groups[i], groups[j]
		if category(a.Status) != category(b.Status) {
			return category(a.Status) < category(b.Status)
		}
		if a.Count != b.Count {
			return a.Count > b.Count
		}
		if !a.LatestAt.Equal(b.LatestAt) {
			return a.LatestAt.After(b.LatestAt)
		}
		if a.Path != b.Path {
			return a.Path < b.Path
		}
		if a.Method != b.Method {
			return a.Method < b.Method
		}
		return a.Status < b.Status
	})
	var counts [3]int
	for _, g := range groups {
		c := category(g.Status)
		if counts[c] >= triageGroupsPerCategory {
			out.OmittedGroups++
			continue
		}
		counts[c]++
		out.Groups = append(out.Groups, g)
	}
	return out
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
	triage := append([]triageSample(nil), m.triage[:len(samples)]...)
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
		ErrorTriage:          errorTriage(triage),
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
