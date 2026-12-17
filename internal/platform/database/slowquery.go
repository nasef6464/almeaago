package database

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type slowQueryStartKey struct{}

type slowQueryState struct {
	started time.Time
	sql     string
}

type slowQueryTracer struct {
	threshold time.Duration
	logger    *slog.Logger
}

func (t *slowQueryTracer) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	return context.WithValue(ctx, slowQueryStartKey{}, slowQueryState{started: time.Now(), sql: data.SQL})
}

func (t *slowQueryTracer) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryEndData) {
	state, ok := ctx.Value(slowQueryStartKey{}).(slowQueryState)
	if !ok {
		return
	}
	elapsed := time.Since(state.started)
	if elapsed < t.threshold {
		return
	}
	logger := t.logger
	if logger == nil {
		logger = slog.Default()
	}
	sql := strings.Join(strings.Fields(state.sql), " ")
	if len(sql) > 240 {
		sql = sql[:240] + "…"
	}
	attrs := []any{"duration_ms", elapsed.Milliseconds(), "sql", sql}
	if data.Err != nil {
		attrs = append(attrs, "error", data.Err.Error())
	}
	// Query text only: bound parameters are never logged.
	logger.Warn("slow_query", attrs...)
}

// configureSlowQueryLogging installs a query tracer when DB_SLOW_QUERY_MS is
// positive (default 500ms). Set it to 0 to disable slow-query warnings.
func configureSlowQueryLogging(cfg *pgxpool.Config) error {
	raw := strings.TrimSpace(os.Getenv("DB_SLOW_QUERY_MS"))
	ms := 500
	if raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 0 || value > 60000 {
			return fmt.Errorf("DB_SLOW_QUERY_MS must be an integer between 0 and 60000")
		}
		ms = value
	}
	if ms == 0 {
		return nil
	}
	cfg.ConnConfig.Tracer = &slowQueryTracer{threshold: time.Duration(ms) * time.Millisecond, logger: slog.Default()}
	return nil
}
