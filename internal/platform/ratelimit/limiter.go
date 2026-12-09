// Package ratelimit is a small in-memory fixed-window limiter.
// It protects a single API instance (Render). It is intentionally simple:
// no Redis dependency, so it keeps working when Redis is down.
package ratelimit

import (
	"sync"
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
	l.mu.Lock()
	defer l.mu.Unlock()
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
		return false, l.Window - now.Sub(l.lastGC)
	}
	if !ok || now.Sub(w.start) >= l.Window {
		l.entries[key] = &window{start: now, count: 1}
		return true, 0
	}
	if w.count >= l.Limit {
		return false, l.Window - now.Sub(w.start)
	}
	w.count++
	return true, 0
}
