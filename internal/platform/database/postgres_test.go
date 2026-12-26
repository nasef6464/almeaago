package database

import (
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPoolLimits(t *testing.T) {
	for _, tc := range []struct {
		max, min         string
		wantMax, wantMin int32
		fail             bool
	}{
		{"", "", 20, 2, false},
		{"1", "", 1, 1, false},
		{"12", "0", 12, 0, false},
		{"2", "3", 0, 0, true},
		{"99999999999", "", 0, 0, true},
		{"0", "", 0, 0, true},
		{"12", "-1", 0, 0, true},
	} {
		t.Run(tc.max+"_"+tc.min, func(t *testing.T) {
			t.Setenv("DB_MAX_CONNS", tc.max)
			t.Setenv("DB_MIN_CONNS", tc.min)
			max, min, err := poolLimits()
			if (err != nil) != tc.fail || max != tc.wantMax || min != tc.wantMin {
				t.Fatalf("got %d/%d, %v", max, min, err)
			}
		})
	}
}

func TestQueryTimeouts(t *testing.T) {
	t.Run("defaults", func(t *testing.T) {
		t.Setenv("DB_STATEMENT_TIMEOUT_MS", "")
		t.Setenv("DB_LOCK_TIMEOUT_MS", "")
		t.Setenv("DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS", "")
		cfg, err := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err != nil {
			t.Fatal(err)
		}
		if err := configureQueryTimeouts(cfg); err != nil {
			t.Fatal(err)
		}
		if got := cfg.ConnConfig.RuntimeParams["statement_timeout"]; got != "10000" {
			t.Fatalf("statement_timeout=%q want 10000", got)
		}
		if got := cfg.ConnConfig.RuntimeParams["lock_timeout"]; got != "3000" {
			t.Fatalf("lock_timeout=%q want 3000", got)
		}
		if got := cfg.ConnConfig.RuntimeParams["idle_in_transaction_session_timeout"]; got != "15000" {
			t.Fatalf("idle_in_transaction_session_timeout=%q want 15000", got)
		}
	})
	t.Run("env override and validation", func(t *testing.T) {
		t.Setenv("DB_STATEMENT_TIMEOUT_MS", "250")
		t.Setenv("DB_LOCK_TIMEOUT_MS", "0")
		cfg, _ := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err := configureQueryTimeouts(cfg); err == nil {
			t.Fatal("lock timeout 0 must be rejected")
		}
		t.Setenv("DB_STATEMENT_TIMEOUT_MS", "250")
		t.Setenv("DB_LOCK_TIMEOUT_MS", "500")
		cfg, _ = pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err := configureQueryTimeouts(cfg); err != nil {
			t.Fatal(err)
		}
		if cfg.ConnConfig.RuntimeParams["statement_timeout"] != "250" || cfg.ConnConfig.RuntimeParams["lock_timeout"] != "500" {
			t.Fatalf("unexpected timeouts: %+v", cfg.ConnConfig.RuntimeParams)
		}
	})
	t.Run("URL parameter wins", func(t *testing.T) {
		t.Setenv("DB_STATEMENT_TIMEOUT_MS", "9999")
		t.Setenv("DB_LOCK_TIMEOUT_MS", "8888")
		cfg, err := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable&statement_timeout=2500")
		if err != nil {
			t.Fatal(err)
		}
		if err := configureQueryTimeouts(cfg); err != nil {
			t.Fatal(err)
		}
		if cfg.ConnConfig.RuntimeParams["statement_timeout"] != "2500" {
			t.Fatalf("URL statement_timeout was overwritten: %q", cfg.ConnConfig.RuntimeParams["statement_timeout"])
		}
	})
}

func TestIdleInTransactionSessionTimeout(t *testing.T) {
	t.Run("env override", func(t *testing.T) {
		t.Setenv("DB_STATEMENT_TIMEOUT_MS", "")
		t.Setenv("DB_LOCK_TIMEOUT_MS", "")
		t.Setenv("DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS", "25000")
		cfg, err := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err != nil {
			t.Fatal(err)
		}
		if err := configureQueryTimeouts(cfg); err != nil {
			t.Fatal(err)
		}
		if got := cfg.ConnConfig.RuntimeParams["idle_in_transaction_session_timeout"]; got != "25000" {
			t.Fatalf("idle_in_transaction_session_timeout=%q want 25000", got)
		}
	})
	t.Run("invalid override rejected", func(t *testing.T) {
		for _, raw := range []string{"0", "999999", "not-a-number"} {
			t.Setenv("DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS", raw)
			cfg, err := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
			if err != nil {
				t.Fatal(err)
			}
			if err := configureQueryTimeouts(cfg); err == nil {
				t.Fatalf("idle timeout %q must be rejected", raw)
			}
		}
	})
	t.Run("URL parameter wins", func(t *testing.T) {
		t.Setenv("DB_STATEMENT_TIMEOUT_MS", "")
		t.Setenv("DB_LOCK_TIMEOUT_MS", "")
		t.Setenv("DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS", "20000")
		cfg, err := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable&idle_in_transaction_session_timeout=7500")
		if err != nil {
			t.Fatal(err)
		}
		if err := configureQueryTimeouts(cfg); err != nil {
			t.Fatal(err)
		}
		if got := cfg.ConnConfig.RuntimeParams["idle_in_transaction_session_timeout"]; got != "7500" {
			t.Fatalf("URL idle_in_transaction_session_timeout was overwritten: %q", got)
		}
	})
}

func TestSlowQueryLoggingConfig(t *testing.T) {
	t.Run("default installs tracer", func(t *testing.T) {
		t.Setenv("DB_SLOW_QUERY_MS", "")
		cfg, err := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err != nil {
			t.Fatal(err)
		}
		if err := configureSlowQueryLogging(cfg); err != nil {
			t.Fatal(err)
		}
		if cfg.ConnConfig.Tracer == nil {
			t.Fatal("expected slow query tracer")
		}
	})
	t.Run("zero disables", func(t *testing.T) {
		t.Setenv("DB_SLOW_QUERY_MS", "0")
		cfg, _ := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err := configureSlowQueryLogging(cfg); err != nil {
			t.Fatal(err)
		}
		if cfg.ConnConfig.Tracer != nil {
			t.Fatal("zero threshold must disable tracer")
		}
	})
	t.Run("negative rejected", func(t *testing.T) {
		t.Setenv("DB_SLOW_QUERY_MS", "-1")
		cfg, _ := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err := configureSlowQueryLogging(cfg); err == nil {
			t.Fatal("negative threshold must fail")
		}
	})
}

func TestConnectTimeout(t *testing.T) {
	t.Run("default bounds dial", func(t *testing.T) {
		t.Setenv("DB_CONNECT_TIMEOUT_MS", "")
		cfg, err := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err != nil {
			t.Fatal(err)
		}
		if err := configureConnectTimeout(cfg); err != nil {
			t.Fatal(err)
		}
		if cfg.ConnConfig.ConnectTimeout.Milliseconds() != 10000 {
			t.Fatalf("ConnectTimeout=%s want 10s", cfg.ConnConfig.ConnectTimeout)
		}
	})
	t.Run("env override and validation", func(t *testing.T) {
		t.Setenv("DB_CONNECT_TIMEOUT_MS", "50")
		cfg, _ := pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err := configureConnectTimeout(cfg); err == nil {
			t.Fatal("connect timeout 50ms must be rejected")
		}
		t.Setenv("DB_CONNECT_TIMEOUT_MS", "2500")
		cfg, _ = pgxpool.ParseConfig("postgres://u:p@localhost:5432/db?sslmode=disable")
		if err := configureConnectTimeout(cfg); err != nil {
			t.Fatal(err)
		}
		if cfg.ConnConfig.ConnectTimeout.Milliseconds() != 2500 {
			t.Fatalf("ConnectTimeout=%s want 2.5s", cfg.ConnConfig.ConnectTimeout)
		}
	})
}
