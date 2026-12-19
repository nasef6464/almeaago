package postgres

import (
	"context"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

type recordedExec struct {
	sql  string
	args []any
}

func TestCreateSessionInsertsQuestionsInOneStatement(t *testing.T) {
	const (
		sessionID = "11111111-1111-4111-8111-111111111111"
		batchID   = "22222222-2222-4222-8222-222222222222"
		qID1      = "33333333-3333-4333-8333-333333333331"
		qID2      = "33333333-3333-4333-8333-333333333332"
		qID3      = "33333333-3333-4333-8333-333333333333"
	)
	duration := 30
	duration32 := int32(duration)
	questionIDs := []string{qID1, qID2, qID3}
	record := realtime.CreateRecord{
		ActorUserID:   "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
		SchoolID:      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
		ClassID:       "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
		SubjectID:     "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
		TeacherID:     "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
		PublishedMode: realtime.PublishedSingle,
		PINHash:       strings.Repeat("a", 64),
		PINExpiresAt:  time.Now().UTC().Add(time.Minute),
		Questions: []realtime.QuestionRef{
			{ID: qID1, Version: 1},
			{ID: qID2, Version: 2, ChallengeDurationSeconds: &duration},
			{ID: qID3, Version: 3},
		},
	}

	var execs []recordedExec
	tx := &stubTx{
		queryRowFn: func(_ context.Context, sql string, _ ...any) pgx.Row {
			switch {
			case strings.Contains(sql, "INSERT INTO classroom_sessions"):
				return scriptedRow{vals: []any{sessionID}}
			case strings.Contains(sql, "INSERT INTO classroom_batches"):
				return scriptedRow{vals: []any{batchID}}
			default:
				t.Fatalf("unexpected transaction QueryRow: %s", sql)
				return scriptedRow{}
			}
		},
		execFn: func(_ context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
			execs = append(execs, recordedExec{sql: sql, args: args})
			return pgconn.CommandTag{}, nil
		},
	}
	audit := &fakeAuditWriter{}
	db := &stubDB{
		beginFn: func(context.Context) (pgx.Tx, error) { return tx, nil },
		queryRowFn: func(_ context.Context, sql string, _ ...any) pgx.Row {
			if !strings.Contains(sql, "FROM classroom_sessions") {
				t.Fatalf("unexpected session read: %s", sql)
			}
			return scriptedRow{}
		},
	}
	repo := &Repository{db: db, audit: audit}

	if _, err := repo.CreateSession(context.Background(), record); err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	if len(execs) != 1 {
		t.Fatalf("classroom_questions inserts = %d, want 1 batched statement: %+v", len(execs), execs)
	}
	insert := execs[0]
	if !strings.Contains(insert.sql, "INSERT INTO classroom_questions") || !strings.Contains(insert.sql, "unnest(") {
		t.Fatalf("question insert is not a single unnest statement: %s", insert.sql)
	}
	if len(insert.args) != 6 {
		t.Fatalf("question insert args = %d, want 6: %#v", len(insert.args), insert.args)
	}
	if insert.args[0] != sessionID || insert.args[1] != batchID {
		t.Fatalf("question insert session/batch = %#v, want %s/%s", insert.args[:2], sessionID, batchID)
	}
	if got := insert.args[2]; !reflect.DeepEqual(got, []int32{0, 1, 2}) {
		t.Fatalf("question ordinals = %#v, want [0 1 2]", got)
	}
	if got := insert.args[3]; !reflect.DeepEqual(got, questionIDs) {
		t.Fatalf("question ids = %#v, want %#v", got, questionIDs)
	}
	if got := insert.args[4]; !reflect.DeepEqual(got, []int32{1, 2, 3}) {
		t.Fatalf("question versions = %#v, want [1 2 3]", got)
	}
	wantDurations := []*int32{nil, &duration32, nil}
	if got := insert.args[5]; !reflect.DeepEqual(got, wantDurations) {
		t.Fatalf("challenge durations = %#v, want [nil 30 nil]", got)
	}
	if len(audit.events) != 1 || audit.events[0].Action != "realtime.classroom.create" {
		t.Fatalf("audit events = %#v, want realtime.classroom.create", audit.events)
	}
}

func TestAppendBatchInsertsQuestionsInOneStatement(t *testing.T) {
	const (
		sessionID = "11111111-1111-4111-8111-111111111111"
		batchID   = "22222222-2222-4222-8222-222222222222"
		qID1      = "33333333-3333-4333-8333-333333333331"
		qID2      = "33333333-3333-4333-8333-333333333332"
		qID3      = "33333333-3333-4333-8333-333333333333"
	)
	questionIDs := []string{qID1, qID2, qID3}
	var lockSQLs []string
	var execs []recordedExec
	tx := &stubTx{
		queryRowFn: func(_ context.Context, sql string, _ ...any) pgx.Row {
			switch {
			case strings.Contains(sql, "max(batch_number)"):
				return scriptedRow{vals: []any{2}}
			case strings.Contains(sql, "max(ordinal)"):
				return scriptedRow{vals: []any{5}}
			case strings.Contains(sql, "INSERT INTO classroom_batches"):
				return scriptedRow{vals: []any{batchID}}
			case strings.Contains(sql, "FROM classroom_sessions"):
				lockSQLs = append(lockSQLs, sql)
				return scriptedRow{vals: []any{realtime.SessionDraft}}
			default:
				t.Fatalf("unexpected transaction QueryRow: %s", sql)
				return scriptedRow{}
			}
		},
		execFn: func(_ context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
			execs = append(execs, recordedExec{sql: sql, args: args})
			return pgconn.CommandTag{}, nil
		},
	}
	audit := &fakeAuditWriter{}
	db := &stubDB{
		beginFn: func(context.Context) (pgx.Tx, error) { return tx, nil },
		queryRowFn: func(_ context.Context, sql string, _ ...any) pgx.Row {
			if !strings.Contains(sql, "FROM classroom_batches") {
				t.Fatalf("unexpected batch read: %s", sql)
			}
			return scriptedRow{}
		},
		queryFn: func(_ context.Context, sql string, _ ...any) (pgx.Rows, error) {
			if !strings.Contains(sql, "FROM classroom_questions") {
				t.Fatalf("unexpected batch questions read: %s", sql)
			}
			return &closeAwareRows{}, nil
		},
	}
	repo := &Repository{db: db, audit: audit}
	_, err := repo.AppendBatch(context.Background(), realtime.AppendBatchRecord{
		ActorUserID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
		SessionID:   sessionID,
		Label:       "batch 2",
		Questions: []realtime.QuestionRef{
			{ID: qID1, Version: 1},
			{ID: qID2, Version: 2},
			{ID: qID3, Version: 3},
		},
	})
	if err != nil {
		t.Fatalf("AppendBatch: %v", err)
	}
	if len(execs) != 1 {
		t.Fatalf("classroom_questions inserts = %d, want 1 batched statement: %+v", len(execs), execs)
	}
	insert := execs[0]
	if !strings.Contains(insert.sql, "INSERT INTO classroom_questions") || !strings.Contains(insert.sql, "unnest(") {
		t.Fatalf("question insert is not a single unnest statement: %s", insert.sql)
	}
	if len(insert.args) != 5 {
		t.Fatalf("question insert args = %d, want 5: %#v", len(insert.args), insert.args)
	}
	if insert.args[0] != sessionID || insert.args[1] != batchID {
		t.Fatalf("question insert session/batch = %#v, want %s/%s", insert.args[:2], sessionID, batchID)
	}
	if got := insert.args[2]; !reflect.DeepEqual(got, []int32{5, 6, 7}) {
		t.Fatalf("appended ordinals = %#v, want [5 6 7]", got)
	}
	if got := insert.args[3]; !reflect.DeepEqual(got, questionIDs) {
		t.Fatalf("appended question ids = %#v, want %#v", got, questionIDs)
	}
	if got := insert.args[4]; !reflect.DeepEqual(got, []int32{1, 2, 3}) {
		t.Fatalf("appended question versions = %#v, want [1 2 3]", got)
	}
	if len(lockSQLs) != 1 || !strings.Contains(lockSQLs[0], "FOR UPDATE") {
		t.Fatalf("AppendBatch session lock = %#v, want one FOR UPDATE", lockSQLs)
	}
	if len(audit.events) != 1 || audit.events[0].Action != "realtime.classroom.batch.append" {
		t.Fatalf("audit events = %#v, want realtime.classroom.batch.append", audit.events)
	}
}
