package ratelimit

import (
	"context"
	"crypto/sha256"
	"fmt"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	redisOpTimeout      = 300 * time.Millisecond
	redisFailureBackoff = 30 * time.Second
)

type limitBackend interface {
	take(ctx context.Context, key string, window time.Duration, limit int) (bool, time.Duration, error)
	refund(ctx context.Context, key string) error
}

type redisBackend struct {
	client *redis.Client
}

var redisTakeScript = redis.NewScript(`
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
if count > tonumber(ARGV[2]) then
  local ttl = redis.call('PTTL', KEYS[1])
  if ttl < 0 then ttl = tonumber(ARGV[1]) end
  return {0, ttl}
end
return {1, 0}
`)

var redisRefundScript = redis.NewScript(`
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current > 0 then redis.call('DECR', KEYS[1]) end
return 1
`)

// NewWithRedis enables shared fixed-window counters when a Redis client is
// supplied. A nil client (or unavailable Redis at runtime) uses memory.
func NewWithRedis(limit int, per time.Duration, client *redis.Client, namespace string) *Limiter {
	l := New(limit, per)
	if client == nil {
		return l
	}
	if namespace == "" {
		namespace = "default"
	}
	l.backend = &redisBackend{client: client}
	l.namespace = namespace
	return l
}

func (l *Limiter) backendReady() bool {
	return l.backend != nil && time.Now().UnixNano() >= l.backendDownUntil.Load()
}

func (l *Limiter) markBackendDown() {
	l.backendDownUntil.Store(time.Now().Add(redisFailureBackoff).UnixNano())
}

func (l *Limiter) backendKey(key string, now time.Time) string {
	window := l.Window
	if window <= 0 {
		window = time.Second
	}
	digest := sha256.Sum256([]byte(key))
	return fmt.Sprintf("almeaa:rl:%s:%x:%d", l.namespace, digest[:12], now.UnixNano()/int64(window))
}

func (l *Limiter) allowBackend(key string) (bool, time.Duration, bool) {
	if !l.backendReady() {
		return false, 0, false
	}
	ctx, cancel := context.WithTimeout(context.Background(), redisOpTimeout)
	defer cancel()
	allowed, wait, err := l.backend.take(ctx, l.backendKey(key, l.now()), l.Window, l.Limit)
	if err != nil {
		l.markBackendDown()
		return false, 0, false
	}
	return allowed, wait, true
}

func (l *Limiter) reserveBackend(key string) (func(), time.Duration, bool) {
	if !l.backendReady() {
		return nil, 0, false
	}
	ctx, cancel := context.WithTimeout(context.Background(), redisOpTimeout)
	defer cancel()
	redisKey := l.backendKey(key, l.now())
	allowed, wait, err := l.backend.take(ctx, redisKey, l.Window, l.Limit)
	if err != nil {
		l.markBackendDown()
		return nil, 0, false
	}
	if !allowed {
		return nil, wait, true
	}
	var once sync.Once
	return func() {
		once.Do(func() {
			refundCtx, refundCancel := context.WithTimeout(context.Background(), redisOpTimeout)
			defer refundCancel()
			if err := l.backend.refund(refundCtx, redisKey); err != nil {
				l.markBackendDown()
			}
		})
	}, 0, true
}

func (b *redisBackend) take(ctx context.Context, key string, window time.Duration, limit int) (bool, time.Duration, error) {
	result, err := redisTakeScript.Run(ctx, b.client, []string{key}, window.Milliseconds(), limit).Int64Slice()
	if err != nil {
		return false, 0, err
	}
	if len(result) != 2 {
		return false, 0, fmt.Errorf("unexpected rate-limit script result")
	}
	return result[0] == 1, time.Duration(result[1]) * time.Millisecond, nil
}

func (b *redisBackend) refund(ctx context.Context, key string) error {
	return redisRefundScript.Run(ctx, b.client, []string{key}).Err()
}
