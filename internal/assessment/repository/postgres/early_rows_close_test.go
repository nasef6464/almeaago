package postgres

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"testing"

	"github.com/jackc/pgx/v5"
)

// zeroScanRow fills every destination with its zero value. It lets unit tests
// drive repository queries that scan many columns without coupling the test to
// the exact column list.
type zeroScanRow struct{}

func (zeroScanRow) Scan(dest ...any) error { return scanZero(dest...) }

func scanZero(dest ...any) error {
	for i, d := range dest {
		v := reflect.ValueOf(d)
		if v.Kind() != reflect.Pointer || v.IsNil() {
			return fmt.Errorf("scan destination %d is %T, want non-nil pointer", i, d)
		}
		v.Elem().SetZero()
	}
	return nil
}

// trackingRows exposes the difference between implicit pgx close-on-exhaustion
// and an explicit Close. Next never closes the rows, so a second Query can only
// succeed when the repository explicitly releases the first result before it.
type trackingRows struct {
	pgx.Rows
	rows   [][]any
	index  int
	closed bool
}

func newTrackingRows(rowCount int) *trackingRows {
	rows := make([][]any, rowCount)
	return &trackingRows{rows: rows}
}

func (r *trackingRows) Next() bool {
	if r.closed || r.index >= len(r.rows) {
		return false
	}
	r.index++
	return true
}

func (r *trackingRows) Scan(dest ...any) error { return scanZero(dest...) }

func (r *trackingRows) Err() error { return nil }

func (r *trackingRows) Close() { r.closed = true }

// closeOrderDB fails any Query that opens while the previous result set is still
// open, and records how many times the repository released rows explicitly.
type closeOrderDB struct {
	batches  []*trackingRows
	next     int
	queryRow pgx.Row
}

func (d *closeOrderDB) Query(_ context.Context, _ string, _ ...any) (pgx.Rows, error) {
	if d.next > 0 && !d.batches[d.next-1].closed {
		return nil, errors.New("query opened before the previous rows were closed")
	}
	if d.next >= len(d.batches) {
		return nil, fmt.Errorf("unexpected query %d", d.next+1)
	}
	r := d.batches[d.next]
	d.next++
	return r, nil
}

func (d *closeOrderDB) QueryRow(context.Context, string, ...any) pgx.Row {
	if d.queryRow != nil {
		return d.queryRow
	}
	return zeroScanRow{}
}

func (d *closeOrderDB) Begin(context.Context) (pgx.Tx, error) {
	return nil, errors.New("Begin is not expected")
}

func TestEarlyRowsCloseBeforeSecondQuery(t *testing.T) {
	ctx := context.Background()
	t.Run("Get", func(t *testing.T) {
		db := &closeOrderDB{batches: []*trackingRows{newTrackingRows(1), newTrackingRows(1)}}
		repo := &Repository{db: db}
		if _, err := repo.Get(ctx, "00000000-0000-4000-8000-000000000001"); err != nil {
			t.Fatalf("Get: %v", err)
		}
		if db.next != 2 {
			t.Fatalf("expected both section and question queries, got %d", db.next)
		}
	})
	t.Run("getPublicAttempt", func(t *testing.T) {
		db := &closeOrderDB{batches: []*trackingRows{newTrackingRows(1), newTrackingRows(1)}}
		repo := &Repository{db: db}
		if _, err := repo.getPublicAttempt(ctx, "00000000-0000-4000-8000-000000000001", []byte("hash")); err != nil {
			t.Fatalf("getPublicAttempt: %v", err)
		}
		if db.next != 2 {
			t.Fatalf("expected question and option queries, got %d", db.next)
		}
	})
	t.Run("GetFoundationCompletion", func(t *testing.T) {
		db := &closeOrderDB{batches: []*trackingRows{newTrackingRows(1), newTrackingRows(1)}}
		repo := &Repository{db: db}
		if _, _, err := repo.GetFoundationCompletion(ctx, "00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003", []string{"00000000-0000-4000-8000-000000000004"}); err != nil {
			t.Fatalf("GetFoundationCompletion: %v", err)
		}
		if db.next != 2 {
			t.Fatalf("expected root and unit queries, got %d", db.next)
		}
	})
}
