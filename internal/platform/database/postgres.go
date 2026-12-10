package database

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func Open(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("parse postgres config: %w", err)
	}

	cfg.MaxConns, cfg.MinConns, err = poolLimits()
	if err != nil {
		return nil, err
	}
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.MaxConnIdleTime = 5 * time.Minute
	cfg.HealthCheckPeriod = 30 * time.Second

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("open postgres pool: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}

	return pool, nil
}

// Keep max connections times API instances below the pooler's capacity.
func poolLimits() (max, minConns int32, err error) {
	max, err = poolLimit("DB_MAX_CONNS", 20, 1)
	if err != nil {
		return 0, 0, err
	}
	minConns, err = poolLimit("DB_MIN_CONNS", min(2, max), 0)
	if err != nil {
		return 0, 0, err
	}
	if minConns > max {
		return 0, 0, fmt.Errorf("DB_MIN_CONNS must not exceed DB_MAX_CONNS")
	}
	return max, minConns, nil
}

func poolLimit(name string, fallback, minimum int32) (int32, error) {
	raw, present := os.LookupEnv(name)
	if !present || raw == "" {
		return fallback, nil
	}
	value, err := strconv.ParseInt(raw, 10, 32)
	if err != nil || value < int64(minimum) {
		return 0, fmt.Errorf("%s must be an integer between %d and 2147483647", name, minimum)
	}
	return int32(value), nil
}
