package postgres

import (
	"context"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// runWithLockRecorder executes one repository operation against a fake
// transaction and returns every QueryRow SQL it issued. Exec is accepted and
// ignored so operations can run to their natural early exit.
func runWithLockRecorder(
	t *testing.T,
	respond func(t *testing.T, sql string) pgx.Row,
	action func(*Repository) error,
) []string {
	t.Helper()
	var sqls []string
	tx := &stubTx{
		queryFn: func(_ context.Context, sql string, _ ...any) (pgx.Rows, error) {
			sqls = append(sqls, sql)
			return &closeAwareRows{}, nil
		},
		queryRowFn: func(_ context.Context, sql string, _ ...any) pgx.Row {
			sqls = append(sqls, sql)
			return respond(t, sql)
		},
		execFn: func(context.Context, string, ...any) (pgconn.CommandTag, error) {
			return pgconn.CommandTag{}, nil
		},
	}
	db := &stubDB{
		beginFn: func(context.Context) (pgx.Tx, error) { return tx, nil },
		queryRowFn: func(context.Context, string, ...any) pgx.Row {
			return scriptedRow{}
		},
	}
	_ = action(&Repository{db: db, audit: &fakeAuditWriter{}})
	return sqls
}

func TestStudentReadLocksUseForShare(t *testing.T) {
	ctx := context.Background()
	const (
		sessionID = "11111111-1111-4111-8111-111111111111"
		pollID    = "22222222-2222-4222-8222-222222222222"
		studentID = "33333333-3333-4333-8333-333333333333"
	)
	cases := []struct {
		name          string
		respond       func(t *testing.T, sql string) pgx.Row
		action        func(*Repository) error
		wantFragments []string
	}{
		{
			name: "UpsertAnswer session and question/batch locks",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				if strings.Contains(sql, "FROM classroom_sessions") {
					ordinal := 0
					return scriptedRow{vals: []any{realtime.SessionLive, realtime.PublishedSingle, "batch-1", &ordinal}}
				}
				if strings.Contains(sql, "FROM classroom_questions") {
					return scriptedRow{err: pgx.ErrNoRows}
				}
				t.Fatalf("unexpected QueryRow: %s", sql)
				return scriptedRow{}
			},
			action: func(r *Repository) error {
				_, err := r.UpsertAnswer(ctx, sessionID, studentID, 0, 0, true)
				return err
			},
			wantFragments: []string{"FOR SHARE", "FOR SHARE OF q,b"},
		},
		{
			name: "VotePoll poll lock",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				if !strings.Contains(sql, "FROM classroom_polls") {
					t.Fatalf("unexpected QueryRow: %s", sql)
				}
				return scriptedRow{vals: []any{realtime.PollActive, []byte(`["a","b"]`), true}}
			},
			action: func(r *Repository) error {
				_, err := r.VotePoll(ctx, sessionID, pollID, studentID, 0)
				return err
			},
			wantFragments: []string{"FOR SHARE"},
		},
		{
			name: "RaiseHand session lock",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				if !strings.Contains(sql, "FROM classroom_sessions") {
					t.Fatalf("unexpected QueryRow: %s", sql)
				}
				return scriptedRow{vals: []any{realtime.SessionDraft}}
			},
			action: func(r *Repository) error {
				_, err := r.RaiseHand(ctx, sessionID, studentID)
				return err
			},
			wantFragments: []string{"FOR SHARE"},
		},
		{
			name: "SaveWhiteboard session lock",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				if !strings.Contains(sql, "FROM classroom_sessions") {
					t.Fatalf("unexpected QueryRow: %s", sql)
				}
				return scriptedRow{vals: []any{realtime.SessionDraft}}
			},
			action: func(r *Repository) error {
				_, err := r.SaveWhiteboard(ctx, sessionID, studentID, realtime.WhiteboardWhite, []byte(`[]`))
				return err
			},
			wantFragments: []string{"FOR SHARE"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			sqls := runWithLockRecorder(t, tc.respond, tc.action)
			if len(sqls) == 0 {
				t.Fatal("no statements were recorded")
			}
			joined := strings.Join(sqls, "\n")
			if strings.Contains(joined, "FOR UPDATE") {
				t.Fatalf("student read path still takes a FOR UPDATE lock: %s", joined)
			}
			for _, fragment := range tc.wantFragments {
				if !strings.Contains(joined, fragment) {
					t.Fatalf("missing %q in lock statements: %s", fragment, joined)
				}
			}
		})
	}
}

func TestTeacherStateChangingLocksRemainForUpdate(t *testing.T) {
	ctx := context.Background()
	const (
		sessionID = "11111111-1111-4111-8111-111111111111"
		pollID    = "22222222-2222-4222-8222-222222222222"
		batchID   = "33333333-3333-4333-8333-333333333333"
		actorID   = "44444444-4444-4444-8444-444444444444"
	)
	cases := []struct {
		name         string
		respond      func(t *testing.T, sql string) pgx.Row
		action       func(*Repository) error
		wantLocked   int
		wantFragment string
	}{
		{
			name: "StartSession",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				return scriptedRow{vals: []any{realtime.SessionDraft, 1}}
			},
			action: func(r *Repository) error {
				_, err := r.StartSession(ctx, sessionID, actorID, 0)
				return err
			},
			wantLocked: 2, // own session + stale-live sweep
		},
		{
			name: "RevealQuestion",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				return scriptedRow{err: pgx.ErrNoRows}
			},
			action: func(r *Repository) error {
				_, err := r.RevealQuestion(ctx, sessionID, actorID, 0)
				return err
			},
			wantLocked: 1, wantFragment: "FOR UPDATE OF q",
		},
		{
			name: "EndBatch",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				switch {
				case strings.Contains(sql, "FROM classroom_sessions"):
					return scriptedRow{vals: []any{realtime.SessionLive, batchID}}
				case strings.Contains(sql, "FROM classroom_batches"):
					return scriptedRow{err: pgx.ErrNoRows}
				default:
					t.Fatalf("unexpected QueryRow: %s", sql)
					return scriptedRow{}
				}
			},
			action: func(r *Repository) error {
				_, err := r.EndBatch(ctx, sessionID, batchID, actorID)
				return err
			},
			wantLocked: 2,
		},
		{
			name: "ClosePoll",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				return scriptedRow{err: pgx.ErrNoRows}
			},
			action: func(r *Repository) error {
				_, err := r.ClosePoll(ctx, sessionID, pollID, actorID)
				return err
			},
			wantLocked: 1,
		},
		{
			name: "FinalizeSession",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				return scriptedRow{err: pgx.ErrNoRows}
			},
			action: func(r *Repository) error {
				_, err := r.FinalizeSession(ctx, sessionID, actorID, nil)
				return err
			},
			wantLocked: 1,
		},
		{
			name: "CreatePoll",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				return scriptedRow{err: pgx.ErrNoRows}
			},
			action: func(r *Repository) error {
				_, err := r.CreatePoll(ctx, realtime.CreatePollRecord{
					ActorUserID: actorID, SessionID: sessionID, Type: realtime.PollOptions2,
					Prompt: "?", Options: []string{"a", "b"}, TimeLimitSeconds: 45,
				})
				return err
			},
			wantLocked: 1,
		},
		{
			name: "ConfigureCompetition",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				switch {
				case strings.Contains(sql, "FROM classroom_sessions"):
					return scriptedRow{vals: []any{realtime.SessionLive, batchID}}
				case strings.Contains(sql, "FROM classroom_batches"):
					return scriptedRow{err: pgx.ErrNoRows}
				default:
					t.Fatalf("unexpected QueryRow: %s", sql)
					return scriptedRow{}
				}
			},
			action: func(r *Repository) error {
				_, err := r.ConfigureCompetition(ctx, sessionID, actorID, 60)
				return err
			},
			wantLocked: 2,
		},
		{
			name: "EndCompetition",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				switch {
				case strings.Contains(sql, "FROM classroom_sessions"):
					return scriptedRow{vals: []any{realtime.SessionLive, batchID}}
				case strings.Contains(sql, "FROM classroom_batches"):
					return scriptedRow{err: pgx.ErrNoRows}
				default:
					t.Fatalf("unexpected QueryRow: %s", sql)
					return scriptedRow{}
				}
			},
			action: func(r *Repository) error {
				_, err := r.EndCompetition(ctx, sessionID, actorID)
				return err
			},
			wantLocked: 2,
		},
		{
			name: "PublishQuestion",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				switch {
				case strings.Contains(sql, "FROM classroom_sessions"):
					return scriptedRow{vals: []any{realtime.SessionLive, realtime.PublishedSingle}}
				case strings.Contains(sql, "FROM classroom_questions"):
					return scriptedRow{err: pgx.ErrNoRows}
				default:
					t.Fatalf("unexpected QueryRow: %s", sql)
					return scriptedRow{}
				}
			},
			action: func(r *Repository) error {
				_, err := r.PublishQuestion(ctx, sessionID, actorID, 0)
				return err
			},
			wantLocked: 2, wantFragment: "FOR UPDATE OF q,b",
		},
		{
			name: "AppendBatch",
			respond: func(t *testing.T, sql string) pgx.Row {
				t.Helper()
				return scriptedRow{err: pgx.ErrNoRows}
			},
			action: func(r *Repository) error {
				_, err := r.AppendBatch(ctx, realtime.AppendBatchRecord{
					ActorUserID: actorID, SessionID: sessionID, Label: "batch",
					Questions: []realtime.QuestionRef{{ID: "55555555-5555-4555-8555-555555555555", Version: 1}},
				})
				return err
			},
			wantLocked: 1,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			sqls := runWithLockRecorder(t, tc.respond, tc.action)
			if len(sqls) == 0 {
				t.Fatal("no statements were recorded")
			}
			locked := 0
			for _, sql := range sqls {
				if strings.Contains(sql, "FOR SHARE") {
					t.Fatalf("%s lost FOR UPDATE exclusivity: %s", tc.name, sql)
				}
				if strings.Contains(sql, "FOR UPDATE") {
					locked++
				}
			}
			if locked != tc.wantLocked {
				t.Fatalf("%s FOR UPDATE statements = %d, want %d: %s", tc.name, locked, tc.wantLocked, strings.Join(sqls, "\n"))
			}
			if tc.wantFragment != "" && !strings.Contains(strings.Join(sqls, "\n"), tc.wantFragment) {
				t.Fatalf("%s missing %q: %s", tc.name, tc.wantFragment, strings.Join(sqls, "\n"))
			}
		})
	}
}
