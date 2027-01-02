package postgres

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"sync"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

type sqlTraceKey struct{}

// traceLabel tags a context so sqlTraceTracer attributes its statements to one
// repository operation.
func traceLabel(ctx context.Context, label string) context.Context {
	return context.WithValue(ctx, sqlTraceKey{}, label)
}

// sqlTraceTracer captures the SQL text issued under labelled contexts. It lets
// integration tests assert the lock clauses and statement counts a repository
// operation really sent to PostgreSQL.
type sqlTraceTracer struct {
	mu      sync.Mutex
	byLabel map[string][]string
}

func newSQLTraceTracer() *sqlTraceTracer {
	return &sqlTraceTracer{byLabel: map[string][]string{}}
}

func (t *sqlTraceTracer) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	if label, ok := ctx.Value(sqlTraceKey{}).(string); ok {
		t.mu.Lock()
		t.byLabel[label] = append(t.byLabel[label], data.SQL)
		t.mu.Unlock()
	}
	return ctx
}

func (t *sqlTraceTracer) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func (t *sqlTraceTracer) statements(label string) []string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return append([]string(nil), t.byLabel[label]...)
}

// zeroScan stores the zero value in every scan destination. It lets fake rows
// satisfy multi-column selects without coupling a test to the column list.
func zeroScan(dest ...any) error {
	for i, d := range dest {
		v := reflect.ValueOf(d)
		if v.Kind() != reflect.Pointer || v.IsNil() {
			return fmt.Errorf("scan destination %d is %T, want non-nil pointer", i, d)
		}
		v.Elem().SetZero()
	}
	return nil
}

// scriptedRow is a pgx.Row backed by optional column values. Destinations
// without a supplied value are zeroed.
type scriptedRow struct {
	vals []any
	err  error
}

func (r scriptedRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	for i, d := range dest {
		if i >= len(r.vals) || r.vals[i] == nil {
			if err := zeroScan(d); err != nil {
				return err
			}
			continue
		}
		v := reflect.ValueOf(d)
		if v.Kind() != reflect.Pointer || v.IsNil() {
			return fmt.Errorf("scan destination %d is %T, want non-nil pointer", i, d)
		}
		src := reflect.ValueOf(r.vals[i])
		dst := v.Elem()
		switch {
		case src.Type().AssignableTo(dst.Type()):
			dst.Set(src)
		case src.Type().ConvertibleTo(dst.Type()):
			dst.Set(src.Convert(dst.Type()))
		default:
			return fmt.Errorf("cannot scan %T into %T at destination %d", r.vals[i], d, i)
		}
	}
	return nil
}

// stubTx embeds the pgx.Tx interface and overrides only the operations a test
// expects, so an unexpected call panics with the offending SQL.
type stubTx struct {
	pgx.Tx
	queryFn    func(context.Context, string, ...any) (pgx.Rows, error)
	queryRowFn func(context.Context, string, ...any) pgx.Row
	execFn     func(context.Context, string, ...any) (pgconn.CommandTag, error)
	commitFn   func(context.Context) error
	rollbackFn func(context.Context) error
}

func (t *stubTx) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	if t.queryFn == nil {
		panic("unexpected stubTx.Query: " + sql)
	}
	return t.queryFn(ctx, sql, args...)
}

func (t *stubTx) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	if t.queryRowFn == nil {
		panic("unexpected stubTx.QueryRow: " + sql)
	}
	return t.queryRowFn(ctx, sql, args...)
}

func (t *stubTx) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	if t.execFn == nil {
		panic("unexpected stubTx.Exec: " + sql)
	}
	return t.execFn(ctx, sql, args...)
}

func (t *stubTx) Commit(ctx context.Context) error {
	if t.commitFn != nil {
		return t.commitFn(ctx)
	}
	return nil
}

func (t *stubTx) Rollback(ctx context.Context) error {
	if t.rollbackFn != nil {
		return t.rollbackFn(ctx)
	}
	return nil
}

type stubDB struct {
	beginFn    func(context.Context) (pgx.Tx, error)
	queryFn    func(context.Context, string, ...any) (pgx.Rows, error)
	queryRowFn func(context.Context, string, ...any) pgx.Row
	execFn     func(context.Context, string, ...any) (pgconn.CommandTag, error)
}

func (d *stubDB) Begin(ctx context.Context) (pgx.Tx, error) {
	if d.beginFn == nil {
		return nil, errors.New("unexpected Begin")
	}
	return d.beginFn(ctx)
}

func (d *stubDB) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	if d.queryFn == nil {
		return nil, errors.New("unexpected Query: " + sql)
	}
	return d.queryFn(ctx, sql, args...)
}

func (d *stubDB) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	if d.queryRowFn == nil {
		panic("unexpected stubDB.QueryRow: " + sql)
	}
	return d.queryRowFn(ctx, sql, args...)
}

func (d *stubDB) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	if d.execFn == nil {
		return pgconn.CommandTag{}, errors.New("unexpected Exec: " + sql)
	}
	return d.execFn(ctx, sql, args...)
}

type fakeAuditWriter struct {
	events []operations.AuditEvent
	err    error
}

func (w *fakeAuditWriter) WriteTx(_ context.Context, _ pgx.Tx, event operations.AuditEvent) error {
	if w.err != nil {
		return w.err
	}
	w.events = append(w.events, event)
	return nil
}

// closeAwareRows never closes itself when exhausted (unlike pgx), so a second
// query can only succeed when the repository explicitly releases the rows.
type closeAwareRows struct {
	pgx.Rows
	rowCount  int
	index     int
	closed    bool
	closeCall int
}

func (r *closeAwareRows) Next() bool {
	if r.closed || r.index >= r.rowCount {
		return false
	}
	r.index++
	return true
}

func (r *closeAwareRows) Scan(dest ...any) error { return zeroScan(dest...) }

func (r *closeAwareRows) Err() error { return nil }

func (r *closeAwareRows) Close() {
	r.closed = true
	r.closeCall++
}
