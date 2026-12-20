// Package ratelimit is a small fixed-window limiter. It can use Redis for
// shared counters across API instances and falls back to bounded in-memory
// counters when Redis is absent or unavailable.
package ratelimit

import (
	"sync"
	"sync/atomic"
	"time"
)

// Bound memory use even if the number of distinct clients spikes.
const maxKeys = 10000

type window struct {
	start time.Time
	count int
}

// Limiter allows at most Limit events per Window for each key.
type Limiter struct {
	Limit  int
	Window time.Duration

	backend          limitBackend
	namespace        string
	backendDownUntil atomic.Int64

	mu      sync.Mutex
	entries map[string]*window
	lastGC  time.Time
	now     func() time.Time
}

func New(limit int, per time.Duration) *Limiter {
	return &Limiter{Limit: limit, Window: per, entries: map[string]*window{}, now: time.Now}
}

// Allow records one event for key. It returns false and the time to wait
// when the key is over its limit.
func (l *Limiter) Allow(key string) (bool, time.Duration) {
	if allowed, wait, handled := l.allowBackend(key); handled {
		return allowed, wait
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	w, wait := l.takeLocked(key)
	return w != nil, wait
}

// Reserve counts an in-flight event atomically and returns a one-use refund.
// Refunds from an expired window cannot change the current window.
func (l *Limiter) Reserve(key string) (refund func(), wait time.Duration) {
	if refund, wait, handled := l.reserveBackend(key); handled {
		return refund, wait
	}
	l.mu.Lock()
	w, wait := l.takeLocked(key)
	l.mu.Unlock()
	if w == nil {
		return nil, wait
	}
	var once sync.Once
	return func() {
		once.Do(func() {
			l.mu.Lock()
			defer l.mu.Unlock()
			if l.entries[key] == w {
				w.count--
				if w.count == 0 {
					delete(l.entries, key)
				}
			}
		})
	}, 0
}

func (l *Limiter) takeLocked(key string) (*window, time.Duration) {
	now := l.now()
	if now.Sub(l.lastGC) > l.Window {
		for k, w := range l.entries {
			if now.Sub(w.start) >= l.Window {
				delete(l.entries, k)
			}
		}
		l.lastGC = now
	}
	w, ok := l.entries[key]
	if !ok && len(l.entries) >= maxKeys {
		return nil, l.Window - now.Sub(l.lastGC)
	}
	if !ok || now.Sub(w.start) >= l.Window {
		w = &window{start: now, count: 1}
		l.entries[key] = w
		return w, 0
	}
	if w.count >= l.Limit {
		return nil, l.Window - now.Sub(w.start)
	}
	w.count++
	return w, 0
}
