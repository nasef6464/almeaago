package postgres

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// errScriptedRows is returned by scriptedRows after the listed rows are read,
// mirroring pgx surfacing a mid-stream rows error through Rows.Err.
var errScriptedRows = errors.New("scripted rows failure")

type scriptedQueryResult struct {
	rows pgx.Rows
	err  error
}

// scriptedDB is a minimal repositoryDB double: Query returns queued row sets
// in order, and any Query beyond the queue fails the test's intent loudly.
type scriptedDB struct {
	queryResults []scriptedQueryResult
	queryRow     pgx.Row
	queryCalls   int
}

func (d *scriptedDB) Query(context.Context, string, ...any) (pgx.Rows, error) {
	if d.queryCalls >= len(d.queryResults) {
		return nil, fmt.Errorf("scriptedDB: unexpected query %d", d.queryCalls+1)
	}
	result := d.queryResults[d.queryCalls]
	d.queryCalls++
	return result.rows, result.err
}

func (d *scriptedDB) QueryRow(context.Context, string, ...any) pgx.Row {
	if d.queryRow == nil {
		return scriptedRow{scan: func(...any) error { return errors.New("scriptedDB: unexpected QueryRow") }}
	}
	return d.queryRow
}

func (d *scriptedDB) Begin(context.Context) (pgx.Tx, error) {
	return nil, errors.New("scriptedDB: Begin is not expected")
}

// scriptedRows emits queued rows and closes itself when Next is exhausted,
// matching pgx: Err only reports the stored failure once rows are closed.
type scriptedRows struct {
	pgx.Rows
	rows   [][]any
	index  int
	err    error
	closed bool
}

func newScriptedRows(err error, rows ...[]any) *scriptedRows {
	return &scriptedRows{rows: rows, err: err}
}

func (r *scriptedRows) Next() bool {
	if r.closed {
		return false
	}
	if r.index >= len(r.rows) {
		r.closed = true
		return false
	}
	r.index++
	return true
}

func (r *scriptedRows) Scan(dest ...any) error {
	if r.closed || r.index == 0 || r.index > len(r.rows) {
		return errors.New("scriptedRows: Scan called without a current row")
	}
	values := r.rows[r.index-1]
	if len(values) != len(dest) {
		return fmt.Errorf("scriptedRows: scan has %d destinations for %d values", len(dest), len(values))
	}
	for i, value := range values {
		switch target := dest[i].(type) {
		case *string:
			text, ok := value.(string)
			if !ok {
				return fmt.Errorf("scriptedRows: column %d is %T, not string", i, value)
			}
			*target = text
		case *bool:
			flag, ok := value.(bool)
			if !ok {
				return fmt.Errorf("scriptedRows: column %d is %T, not bool", i, value)
			}
			*target = flag
		case *int:
			number, ok := value.(int)
			if !ok {
				return fmt.Errorf("scriptedRows: column %d is %T, not int", i, value)
			}
			*target = number
		default:
			return fmt.Errorf("scriptedRows: unsupported scan destination %T", dest[i])
		}
	}
	return nil
}

func (r *scriptedRows) Err() error {
	if !r.closed {
		return nil
	}
	return r.err
}

func (r *scriptedRows) Close() { r.closed = true }

type scriptedRow struct {
	scan func(dest ...any) error
}

func (r scriptedRow) Scan(dest ...any) error { return r.scan(dest...) }

func scriptedAssignmentRow() pgx.Row {
	createdAt := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	return scriptedRow{scan: func(dest ...any) error {
		if len(dest) != 11 {
			return fmt.Errorf("assignment row: got %d scan destinations", len(dest))
		}
		*dest[0].(*string) = "assignment-1"
		*dest[1].(*string) = "assessment-1"
		*dest[2].(*int) = 3
		*dest[3].(*string) = ""
		*dest[4].(*assessment.AssignmentStatus) = assessment.AssignmentActive
		*dest[5].(**time.Time) = nil
		*dest[6].(**time.Time) = nil
		*dest[7].(**int) = nil
		*dest[8].(*string) = "supervisor message"
		*dest[9].(*time.Time) = createdAt
		*dest[10].(*time.Time) = createdAt.Add(time.Hour)
		return nil
	}}
}

func TestGetFoundationCompletionReturnsRootRowsError(t *testing.T) {
	db := &scriptedDB{queryResults: []scriptedQueryResult{
		{rows: newScriptedRows(errScriptedRows, []any{"root-1", true})},
		{rows: newScriptedRows(nil)},
	}}
	repo := &Repository{db: db}

	foundation, locked, err := repo.GetFoundationCompletion(context.Background(), "student-1", "path-1", "subject-1", nil)
	if !errors.Is(err, errScriptedRows) {
		t.Fatalf("expected root rows error, got %v", err)
	}
	if db.queryCalls != 1 {
		t.Fatalf("units query must not run after root rows error: got %d query calls", db.queryCalls)
	}
	if !reflect.DeepEqual(locked, []string{"root-1"}) {
		t.Fatalf("partial locked topics must be preserved, got %v", locked)
	}
	if _, ok := foundation["root-1"]; !ok {
		t.Fatalf("partial root topics must be preserved, got %v", foundation)
	}
}

func TestGetFoundationCompletionReturnsUnitsRowsError(t *testing.T) {
	db := &scriptedDB{queryResults: []scriptedQueryResult{
		{rows: newScriptedRows(nil,
			[]any{"root-1", false},
			[]any{"root-2", true},
		)},
		{rows: newScriptedRows(errScriptedRows, []any{"root-1", 4, 2})},
	}}
	repo := &Repository{db: db}

	foundation, locked, err := repo.GetFoundationCompletion(context.Background(), "student-1", "path-1", "subject-1", []string{"quiz-1"})
	if !errors.Is(err, errScriptedRows) {
		t.Fatalf("expected units rows error, got %v", err)
	}
	if db.queryCalls != 2 {
		t.Fatalf("expected two queries, got %d", db.queryCalls)
	}
	if !reflect.DeepEqual(locked, []string{"root-2"}) {
		t.Fatalf("locked topics: got %v", locked)
	}
	detail := foundation["root-1"]
	if detail.Total != 4 || detail.Completed != 2 || detail.Percent != 50 || detail.Complete {
		t.Fatalf("partial unit progress must be preserved, got %+v", detail)
	}
}

func TestGetAssignmentReturnsUserRowsError(t *testing.T) {
	db := &scriptedDB{
		queryRow: scriptedAssignmentRow(),
		queryResults: []scriptedQueryResult{
			{rows: newScriptedRows(errScriptedRows, []any{"user-1"})},
			{rows: newScriptedRows(nil)},
		},
	}
	repo := &Repository{db: db}

	a, err := repo.getAssignment(context.Background(), "assignment-1")
	if !errors.Is(err, errScriptedRows) {
		t.Fatalf("expected user rows error, got %v", err)
	}
	if db.queryCalls != 1 {
		t.Fatalf("class query must not run after user rows error: got %d query calls", db.queryCalls)
	}
	if a.ID != "assignment-1" || !reflect.DeepEqual(a.UserIDs, []string{"user-1"}) {
		t.Fatalf("partial assignment users must be preserved, got %+v", a)
	}
}

func TestGetAssignmentReturnsClassRowsError(t *testing.T) {
	db := &scriptedDB{
		queryRow: scriptedAssignmentRow(),
		queryResults: []scriptedQueryResult{
			{rows: newScriptedRows(nil, []any{"user-1"}, []any{"user-2"})},
			{rows: newScriptedRows(errScriptedRows, []any{"class-1"})},
		},
	}
	repo := &Repository{db: db}

	a, err := repo.getAssignment(context.Background(), "assignment-1")
	if !errors.Is(err, errScriptedRows) {
		t.Fatalf("expected class rows error, got %v", err)
	}
	if db.queryCalls != 2 {
		t.Fatalf("expected two queries, got %d", db.queryCalls)
	}
	if !reflect.DeepEqual(a.UserIDs, []string{"user-1", "user-2"}) || !reflect.DeepEqual(a.ClassIDs, []string{"class-1"}) {
		t.Fatalf("partial assignment targets must be preserved, got %+v", a)
	}
}
