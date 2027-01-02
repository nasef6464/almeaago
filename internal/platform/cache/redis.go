package cache

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

// OpenOptional returns a Redis client without requiring Redis to be reachable.
// Only a malformed URL is an error. Short timeouts and one retry keep a Redis
// outage bounded. Realtime features that depend on Redis can still fail.
func OpenOptional(url string) (*redis.Client, error) {
	opts, err := redis.ParseURL(url)
	if err != nil {
		return nil, fmt.Errorf("invalid Redis URL")
	}
	opts.DialTimeout = 500 * time.Millisecond
	opts.ReadTimeout = 500 * time.Millisecond
	opts.WriteTimeout = 500 * time.Millisecond
	opts.MaxRetries = 1
	opts.DialerRetries = 2 // one initial dial plus one retry
	opts.ContextTimeoutEnabled = true
	// The library default pool is 10x GOMAXPROCS connections, each with its
	// own buffers. Cache/rate-limit/realtime-publish operations are short,
	// so a small VPS can cap the pool (REDIS_POOL_SIZE, e.g. 16) to bound
	// that resident memory; unset keeps the library default.
	if raw := strings.TrimSpace(os.Getenv("REDIS_POOL_SIZE")); raw != "" {
		poolSize, err := strconv.Atoi(raw)
		if err != nil || poolSize < 1 || poolSize > 256 {
			return nil, fmt.Errorf("REDIS_POOL_SIZE must be an integer between 1 and 256")
		}
		opts.PoolSize = poolSize
		if opts.MinIdleConns > poolSize {
			opts.MinIdleConns = poolSize
		}
	}
	return redis.NewClient(opts), nil
}

func Open(ctx context.Context, url string) (*redis.Client, error) {
	opts, err := redis.ParseURL(url)
	if err != nil {
		return nil, fmt.Errorf("parse redis url: %w", err)
	}

	client := redis.NewClient(opts)
	pingCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	if err := client.Ping(pingCtx).Err(); err != nil {
		_ = client.Close()
		return nil, fmt.Errorf("ping redis: %w", err)
	}

	return client, nil
}
