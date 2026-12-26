package database

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"strings"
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
	if err := configureConnectTimeout(cfg); err != nil {
		return nil, err
	}
	if err := configureQueryTimeouts(cfg); err != nil {
		return nil, err
	}
	if err := configureSlowQueryLogging(cfg); err != nil {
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

// configureConnectTimeout bounds TCP/TLS connection establishment during both
// startup and background pool reconnects so an unreachable database cannot
// stall pool slots indefinitely.
func configureConnectTimeout(cfg *pgxpool.Config) error {
	if cfg.ConnConfig.ConnectTimeout > 0 {
		return nil
	}
	value, err := queryTimeoutMS("DB_CONNECT_TIMEOUT_MS", 10000, 100, 60000)
	if err != nil {
		return err
	}
	cfg.ConnConfig.ConnectTimeout = time.Duration(value) * time.Millisecond
	return nil
}

// configureQueryTimeouts bounds a single SQL statement, a lock wait, and idle
// time inside a transaction so a slow, blocked, or abandoned query cannot pin
// a pool connection indefinitely. Values already present in DATABASE_URL win;
// operators can override defaults via env.
func configureQueryTimeouts(cfg *pgxpool.Config) error {
	if cfg.ConnConfig.RuntimeParams == nil {
		cfg.ConnConfig.RuntimeParams = map[string]string{}
	}
	for _, setting := range []struct {
		env      string
		param    string
		fallback int
		min, max int
	}{
		{"DB_STATEMENT_TIMEOUT_MS", "statement_timeout", 10000, 100, 300000},
		{"DB_LOCK_TIMEOUT_MS", "lock_timeout", 3000, 100, 60000},
		{"DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS", "idle_in_transaction_session_timeout", 15000, 100, 300000},
	} {
		if _, present := cfg.ConnConfig.RuntimeParams[setting.param]; present {
			continue
		}
		value, err := queryTimeoutMS(setting.env, setting.fallback, setting.min, setting.max)
		if err != nil {
			return err
		}
		cfg.ConnConfig.RuntimeParams[setting.param] = strconv.Itoa(value)
	}
	return nil
}

func queryTimeoutMS(name string, fallback, min, max int) (int, error) {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < min || value > max {
		return 0, fmt.Errorf("%s must be an integer between %d and %d", name, min, max)
	}
	return value, nil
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
