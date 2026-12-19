package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// earlyRowsCloseDB fails any query that opens while the previous result set is
// still open. closeAwareRows never closes implicitly, so only an explicit
// rows.Close() lets the repository issue its next query or row lookup.
type earlyRowsCloseDB struct {
	batches       []*closeAwareRows
	next          int
	queryRowCalls int
	queryRowFn    func(call int, sql string) pgx.Row
}

func (d *earlyRowsCloseDB) Query(_ context.Context, sql string, _ ...any) (pgx.Rows, error) {
	if d.next > 0 && !d.batches[d.next-1].closed {
		return nil, fmt.Errorf("query opened before previous rows were closed: %s", sql)
	}
	if d.next >= len(d.batches) {
		return nil, fmt.Errorf("unexpected query: %s", sql)
	}
	r := d.batches[d.next]
	d.next++
	return r, nil
}

func (d *earlyRowsCloseDB) QueryRow(_ context.Context, sql string, _ ...any) pgx.Row {
	if d.next > 0 && !d.batches[d.next-1].closed {
		return scriptedRow{err: errors.New("row lookup opened before previous rows were closed")}
	}
	d.queryRowCalls++
	if d.queryRowFn != nil {
		return d.queryRowFn(d.queryRowCalls, sql)
	}
	return scriptedRow{}
}

func (d *earlyRowsCloseDB) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, errors.New("unexpected Exec")
}

func (d *earlyRowsCloseDB) Begin(context.Context) (pgx.Tx, error) {
	return nil, errors.New("unexpected Begin")
}

func TestEarlyRowsCloseBeforeNextQuery(t *testing.T) {
	ctx := context.Background()
	t.Run("Aggregate closes question rows before distribution query", func(t *testing.T) {
		questions := &closeAwareRows{rowCount: 1}
		distributions := &closeAwareRows{rowCount: 1}
		db := &earlyRowsCloseDB{batches: []*closeAwareRows{questions, distributions}}
		repo := &Repository{db: db}
		if _, err := repo.Aggregate(ctx, "00000000-0000-4000-8000-000000000001"); err != nil {
			t.Fatalf("Aggregate: %v", err)
		}
		if db.next != 2 {
			t.Fatalf("queries = %d, want 2 (questions, distributions)", db.next)
		}
		if !questions.closed || questions.closeCall == 0 {
			t.Fatalf("question rows were not explicitly closed: %+v", questions)
		}
		if !distributions.closed || distributions.closeCall == 0 {
			t.Fatalf("distribution rows were not explicitly closed: %+v", distributions)
		}
	})
	t.Run("getPollByID closes vote rows before student vote lookup", func(t *testing.T) {
		votes := &closeAwareRows{rowCount: 1}
		db := &earlyRowsCloseDB{
			batches: []*closeAwareRows{votes},
			queryRowFn: func(call int, sql string) pgx.Row {
				switch call {
				case 1:
					if !strings.Contains(sql, "FROM classroom_polls") {
						t.Fatalf("first row lookup is not the poll: %s", sql)
					}
					return scriptedRow{vals: []any{
						"poll-1", "session-1", realtime.PollOptions2, "هل واضح؟",
						[]byte(`["نعم","لا"]`), nil, 45, realtime.PollActive, time.Time{}, nil,
					}}
				case 2:
					if !strings.Contains(sql, "FROM classroom_poll_votes") {
						t.Fatalf("second row lookup is not the student vote: %s", sql)
					}
					return scriptedRow{vals: []any{1}}
				default:
					t.Fatalf("unexpected QueryRow call %d: %s", call, sql)
					return scriptedRow{}
				}
			},
		}
		repo := &Repository{db: db}
		poll, err := repo.getPollByID(ctx, "session-1", "poll-1", "student-1")
		if err != nil {
			t.Fatalf("getPollByID: %v", err)
		}
		if db.next != 1 {
			t.Fatalf("queries = %d, want 1 (vote counts)", db.next)
		}
		if db.queryRowCalls != 2 {
			t.Fatalf("row lookups = %d, want 2 (poll, student vote)", db.queryRowCalls)
		}
		if !votes.closed || votes.closeCall == 0 {
			t.Fatalf("vote rows were not explicitly closed: %+v", votes)
		}
		if poll.MyVote == nil || *poll.MyVote != 1 {
			t.Fatalf("myVote = %v, want 1", poll.MyVote)
		}
	})
}
