package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// realtimeIntegrationPool opens a pool against DATABASE_URL with an optional
// statement tracer so integration tests can observe the SQL the repository
// actually sends.
func realtimeIntegrationPool(t *testing.T, tracer pgx.QueryTracer) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 8
	if tracer != nil {
		cfg.ConnConfig.Tracer = tracer
	}
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

type questionRowSnapshot struct {
	ordinal    int
	batchID    string
	questionID string
	version    int
	duration   *int
}

func loadQuestionRows(
	t *testing.T,
	ctx context.Context,
	pool *pgxpool.Pool,
	sessionID string,
) []questionRowSnapshot {
	t.Helper()
	rows, err := pool.Query(ctx, `
		SELECT ordinal,batch_id::text,question_id::text,question_version,challenge_duration_seconds
		FROM classroom_questions
		WHERE session_id=$1::uuid
		ORDER BY ordinal
	`, sessionID)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []questionRowSnapshot
	for rows.Next() {
		var item questionRowSnapshot
		if err = rows.Scan(&item.ordinal, &item.batchID, &item.questionID, &item.version, &item.duration); err != nil {
			t.Fatal(err)
		}
		out = append(out, item)
	}
	if err = rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// realtimeLockTimeoutPool is a separate pool whose connections fail quickly
// with SQLSTATE 55P03 (lock_not_available) instead of waiting when a
// conflicting row lock is held. It turns the teacher-lock checks into direct
// evidence of lock conflict rather than an elapsed-time observation.
func realtimeLockTimeoutPool(t *testing.T, tracer pgx.QueryTracer) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 4
	if tracer != nil {
		cfg.ConnConfig.Tracer = tracer
	}
	cfg.AfterConnect = func(ctx context.Context, conn *pgx.Conn) error {
		_, execErr := conn.Exec(ctx, "SET lock_timeout = '500ms'")
		return execErr
	}
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestRealtimeLockCompatibilityPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()
	tracer := newSQLTraceTracer()
	pool := realtimeIntegrationPool(t, tracer)
	blockedRepo := New(realtimeLockTimeoutPool(t, tracer), operationsrepo.NewAuditWriter())

	teacherID := newTestUUID()
	studentA := newTestUUID()
	studentB := newTestUUID()
	schoolID := newTestUUID()
	classID := newTestUUID()
	pathID := newTestUUID()
	subjectID := newTestUUID()
	question1 := newTestUUID()
	question2 := newTestUUID()
	question3 := newTestUUID()

	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cleanCancel()
		statements := []struct {
			sql  string
			args []any
		}{
			{`DELETE FROM audit_logs WHERE resource_id IN (SELECT id::text FROM classroom_sessions WHERE school_id=$1::uuid)`, []any{schoolID}},
			{`DELETE FROM classroom_poll_votes WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, []any{schoolID}},
			{`DELETE FROM classroom_polls WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, []any{schoolID}},
			{`DELETE FROM classroom_hand_raises WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, []any{schoolID}},
			{`DELETE FROM classroom_whiteboards WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, []any{schoolID}},
			{`DELETE FROM classroom_responses WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, []any{schoolID}},
			{`DELETE FROM classroom_participants WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, []any{schoolID}},
			{`UPDATE classroom_sessions SET active_batch_id=NULL,active_question_ordinal=NULL WHERE school_id=$1::uuid`, []any{schoolID}},
			{`DELETE FROM classroom_questions WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, []any{schoolID}},
			{`DELETE FROM classroom_batches WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, []any{schoolID}},
			{`DELETE FROM classroom_sessions WHERE school_id=$1::uuid`, []any{schoolID}},
			{`DELETE FROM question_versions WHERE question_id IN ($1::uuid,$2::uuid,$3::uuid)`, []any{question1, question2, question3}},
			{`DELETE FROM questions WHERE id IN ($1::uuid,$2::uuid,$3::uuid)`, []any{question1, question2, question3}},
			{`DELETE FROM subjects WHERE id=$1::uuid`, []any{subjectID}},
			{`DELETE FROM paths WHERE id=$1::uuid`, []any{pathID}},
			{`DELETE FROM classes WHERE id=$1::uuid`, []any{classID}},
			{`DELETE FROM schools WHERE id=$1::uuid`, []any{schoolID}},
			{`DELETE FROM users WHERE id IN ($1::uuid,$2::uuid,$3::uuid)`, []any{teacherID, studentA, studentB}},
		}
		for _, statement := range statements {
			_, _ = pool.Exec(cleanCtx, statement.sql, statement.args...)
		}
	})

	seedTx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	seedSteps := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'معلم B1','hash','active')`, []any{teacherID, "b1-t-" + teacherID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'طالب أ','hash','active')`, []any{studentA, "b1-a-" + studentA + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'طالب ب','hash','active')`, []any{studentB, "b1-b-" + studentB + "@test.local"}},
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة B1','active')`, []any{schoolID, "B1-" + schoolID[:8]}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'صف B1','active')`, []any{classID, schoolID, "B1C-" + classID[:8]}},
		{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,$2,'مسار B1','active')`, []any{pathID, "B1P-" + pathID[:8]}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'مادة B1','active')`, []any{subjectID, pathID, "B1S-" + subjectID[:8]}},
	}
	for i, questionID := range []string{question1, question2, question3} {
		seedSteps = append(seedSteps,
			struct {
				sql  string
				args []any
			}{`INSERT INTO questions(id,question_code,current_version,workflow_status,subject_id) VALUES($1::uuid,$2,1,'approved',$3::uuid)`, []any{questionID, fmt.Sprintf("B1Q-%d-%s", i, questionID[:8]), subjectID}},
			struct {
				sql  string
				args []any
			}{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1::uuid,1,'mcq','2+2=?',1,'لأن 2+2=4')`, []any{questionID}},
		)
	}
	for _, step := range seedSteps {
		if _, err = seedTx.Exec(ctx, step.sql, step.args...); err != nil {
			_ = seedTx.Rollback(ctx)
			t.Fatalf("seed failed (%s): %v", step.sql, err)
		}
	}
	if err = seedTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}

	repo := New(pool, operationsrepo.NewAuditWriter())
	duration := 45
	sess, err := repo.CreateSession(traceLabel(ctx, "CreateSession"), realtime.CreateRecord{
		ActorUserID:   teacherID,
		SchoolID:      schoolID,
		ClassID:       classID,
		SubjectID:     subjectID,
		TeacherID:     teacherID,
		PublishedMode: realtime.PublishedSingle,
		PINHash:       strings.Repeat("c", 64),
		PINExpiresAt:  time.Now().UTC().Add(30 * time.Minute),
		Questions: []realtime.QuestionRef{
			{ID: question1, Version: 1},
			{ID: question2, Version: 1, ChallengeDurationSeconds: &duration},
		},
	})
	if err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	if sess.Status != realtime.SessionDraft {
		t.Fatalf("created session status = %q, want draft", sess.Status)
	}
	var batch1ID string
	if err = pool.QueryRow(ctx, `SELECT batch_id::text FROM classroom_questions WHERE session_id=$1::uuid AND ordinal=0`, sess.ID).Scan(&batch1ID); err != nil {
		t.Fatal(err)
	}
	if got, want := loadQuestionRows(t, ctx, pool, sess.ID), []questionRowSnapshot{
		{ordinal: 0, batchID: batch1ID, questionID: question1, version: 1},
		{ordinal: 1, batchID: batch1ID, questionID: question2, version: 1, duration: &duration},
	}; !reflect.DeepEqual(got, want) {
		t.Fatalf("CreateSession persisted questions = %#v, want %#v", got, want)
	}

	started, err := repo.StartSession(traceLabel(ctx, "StartSession"), sess.ID, teacherID, sess.Revision)
	if err != nil {
		t.Fatalf("StartSession: %v", err)
	}
	if started.Status != realtime.SessionLive {
		t.Fatalf("started status = %q, want live", started.Status)
	}
	if _, err = repo.PublishQuestion(traceLabel(ctx, "PublishQuestion"), sess.ID, teacherID, 0); err != nil {
		t.Fatalf("PublishQuestion: %v", err)
	}
	if _, err = repo.JoinSession(ctx, sess.ID, studentA, "qr"); err != nil {
		t.Fatalf("JoinSession student A: %v", err)
	}
	if _, err = repo.JoinSession(ctx, sess.ID, studentB, "qr"); err != nil {
		t.Fatalf("JoinSession student B: %v", err)
	}
	appended, err := repo.AppendBatch(traceLabel(ctx, "AppendBatch"), realtime.AppendBatchRecord{
		ActorUserID: teacherID,
		SessionID:   sess.ID,
		Label:       "الدفعة 2",
		Questions:   []realtime.QuestionRef{{ID: question3, Version: 1}},
	})
	if err != nil {
		t.Fatalf("AppendBatch: %v", err)
	}
	if got, want := loadQuestionRows(t, ctx, pool, sess.ID), []questionRowSnapshot{
		{ordinal: 0, batchID: batch1ID, questionID: question1, version: 1},
		{ordinal: 1, batchID: batch1ID, questionID: question2, version: 1, duration: &duration},
		{ordinal: 2, batchID: appended.ID, questionID: question3, version: 1},
	}; !reflect.DeepEqual(got, want) {
		t.Fatalf("AppendBatch persisted questions = %#v, want %#v", got, want)
	}

	poll, err := repo.CreatePoll(traceLabel(ctx, "CreatePoll"), realtime.CreatePollRecord{
		ActorUserID:      teacherID,
		SessionID:        sess.ID,
		Type:             realtime.PollOptions2,
		Prompt:           "هل واضح؟",
		Options:          []string{"نعم", "لا"},
		TimeLimitSeconds: 45,
	})
	if err != nil {
		t.Fatalf("CreatePoll: %v", err)
	}

	// Shared-lock compatibility: while another transaction holds FOR SHARE on
	// the session, the active question/batch and the poll, every student read
	// path must still succeed. A lingering FOR UPDATE would block until the
	// timeout and fail these calls.
	holder, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var lockedValue string
	if err = holder.QueryRow(ctx, `SELECT status FROM classroom_sessions WHERE id=$1::uuid FOR SHARE`, sess.ID).Scan(&lockedValue); err != nil {
		_ = holder.Rollback(ctx)
		t.Fatalf("hold shared session lock: %v", err)
	}
	if err = holder.QueryRow(ctx, `SELECT q.batch_id::text FROM classroom_questions q JOIN classroom_batches b ON b.id=q.batch_id AND b.session_id=q.session_id WHERE q.session_id=$1::uuid AND q.ordinal=0 FOR SHARE OF q,b`, sess.ID).Scan(&lockedValue); err != nil {
		_ = holder.Rollback(ctx)
		t.Fatalf("hold shared question/batch lock: %v", err)
	}
	if err = holder.QueryRow(ctx, `SELECT status FROM classroom_polls WHERE id=$1::uuid FOR SHARE`, poll.ID).Scan(&lockedValue); err != nil {
		_ = holder.Rollback(ctx)
		t.Fatalf("hold shared poll lock: %v", err)
	}
	answerCtx, answerCancel := context.WithTimeout(ctx, 5*time.Second)
	_, err = repo.UpsertAnswer(traceLabel(answerCtx, "UpsertAnswer"), sess.ID, studentA, 0, 0, true)
	answerCancel()
	if err != nil {
		t.Fatalf("UpsertAnswer must not block on shared row locks: %v", err)
	}
	handCtx, handCancel := context.WithTimeout(ctx, 5*time.Second)
	_, err = repo.RaiseHand(traceLabel(handCtx, "RaiseHand"), sess.ID, studentB)
	handCancel()
	if err != nil {
		t.Fatalf("RaiseHand must not block on a shared session lock: %v", err)
	}
	boardCtx, boardCancel := context.WithTimeout(ctx, 5*time.Second)
	_, err = repo.SaveWhiteboard(traceLabel(boardCtx, "SaveWhiteboard"), sess.ID, teacherID, realtime.WhiteboardWhite, json.RawMessage(`[{"id":"el-1","tool":"pen"}]`))
	boardCancel()
	if err != nil {
		t.Fatalf("SaveWhiteboard must not block on a shared session lock: %v", err)
	}
	voteCtx, voteCancel := context.WithTimeout(ctx, 5*time.Second)
	voted, err := repo.VotePoll(traceLabel(voteCtx, "VotePoll"), sess.ID, poll.ID, studentA, 0)
	voteCancel()
	if err != nil {
		t.Fatalf("VotePoll must not block on a shared poll lock: %v", err)
	}
	if voted.TotalVotes != 1 || voted.Counts["0"] != 1 {
		t.Fatalf("VotePoll counts = %+v, want one vote for option 0", voted)
	}
	secondAnswerCtx, secondAnswerCancel := context.WithTimeout(ctx, 5*time.Second)
	_, err = repo.UpsertAnswer(traceLabel(secondAnswerCtx, "UpsertAnswer"), sess.ID, studentB, 0, 1, false)
	secondAnswerCancel()
	if err != nil {
		t.Fatalf("second concurrent UpsertAnswer must not block on shared row locks: %v", err)
	}
	if err = holder.Rollback(ctx); err != nil {
		t.Fatalf("release shared locks: %v", err)
	}

	blocked := func(t *testing.T, action func(*Repository) error) {
		t.Helper()
		err := action(blockedRepo)
		if err == nil {
			t.Fatal("operation succeeded while a conflicting shared lock was held; expected a FOR UPDATE lock conflict")
		}
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "55P03" {
			t.Fatalf("expected lock_not_available (55P03) while a shared lock was held, got %v", err)
		}
	}
	beginSharedSessionLock := func(t *testing.T) pgx.Tx {
		t.Helper()
		tx, beginErr := pool.Begin(ctx)
		if beginErr != nil {
			t.Fatal(beginErr)
		}
		var status string
		if scanErr := tx.QueryRow(ctx, `SELECT status FROM classroom_sessions WHERE id=$1::uuid FOR SHARE`, sess.ID).Scan(&status); scanErr != nil {
			_ = tx.Rollback(ctx)
			t.Fatalf("hold shared session lock: %v", scanErr)
		}
		return tx
	}

	// RevealQuestion keeps FOR UPDATE: a held FOR SHARE blocks the reveal.
	lock := beginSharedSessionLock(t)
	blocked(t, func(r *Repository) error {
		_, revealErr := r.RevealQuestion(traceLabel(ctx, "RevealQuestion"), sess.ID, teacherID, 0)
		return revealErr
	})
	if err = lock.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	revealed, err := repo.RevealQuestion(traceLabel(ctx, "RevealQuestion"), sess.ID, teacherID, 0)
	if err != nil {
		t.Fatalf("RevealQuestion after releasing the shared lock: %v", err)
	}
	if revealed.RevealedAt == nil {
		t.Fatalf("RevealQuestion did not set revealedAt: %+v", revealed)
	}

	// ClosePoll keeps FOR UPDATE on the poll row held by VotePoll as FOR SHARE.
	pollLock, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if err = pollLock.QueryRow(ctx, `SELECT status FROM classroom_polls WHERE id=$1::uuid FOR SHARE`, poll.ID).Scan(&lockedValue); err != nil {
		_ = pollLock.Rollback(ctx)
		t.Fatalf("hold shared poll lock: %v", err)
	}
	blocked(t, func(r *Repository) error {
		_, closeErr := r.ClosePoll(traceLabel(ctx, "ClosePoll"), sess.ID, poll.ID, teacherID)
		return closeErr
	})
	if err = pollLock.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	closedPoll, err := repo.ClosePoll(traceLabel(ctx, "ClosePoll"), sess.ID, poll.ID, teacherID)
	if err != nil {
		t.Fatalf("ClosePoll after releasing the shared lock: %v", err)
	}
	if closedPoll.Status != realtime.PollClosed {
		t.Fatalf("closed poll status = %q, want closed", closedPoll.Status)
	}

	if _, err = repo.ConfigureCompetition(traceLabel(ctx, "ConfigureCompetition"), sess.ID, teacherID, 60); err != nil {
		t.Fatalf("ConfigureCompetition: %v", err)
	}
	if _, err = repo.EndCompetition(traceLabel(ctx, "EndCompetition"), sess.ID, teacherID); err != nil {
		t.Fatalf("EndCompetition: %v", err)
	}

	// EndBatch keeps FOR UPDATE on the batch row.
	batchLock, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var batchEnded *time.Time
	if err = batchLock.QueryRow(ctx, `SELECT ended_at FROM classroom_batches WHERE id=$1::uuid AND session_id=$2::uuid FOR SHARE`, batch1ID, sess.ID).Scan(&batchEnded); err != nil {
		_ = batchLock.Rollback(ctx)
		t.Fatalf("hold shared batch lock: %v", err)
	}
	blocked(t, func(r *Repository) error {
		_, endErr := r.EndBatch(traceLabel(ctx, "EndBatch"), sess.ID, batch1ID, teacherID)
		return endErr
	})
	if err = batchLock.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	endedBatch, err := repo.EndBatch(traceLabel(ctx, "EndBatch"), sess.ID, batch1ID, teacherID)
	if err != nil {
		t.Fatalf("EndBatch after releasing the shared lock: %v", err)
	}
	if endedBatch.EndedAt == nil {
		t.Fatalf("EndBatch did not set endedAt: %+v", endedBatch)
	}

	// FinalizeSession keeps FOR UPDATE on the session row. It must block while
	// a reader-style FOR SHARE lock is held; the call is not retried so this
	// test leaves no immutable report snapshot behind.
	finalizeLock := beginSharedSessionLock(t)
	blocked(t, func(r *Repository) error {
		_, finalizeErr := r.FinalizeSession(traceLabel(ctx, "FinalizeSession"), sess.ID, teacherID, []string{studentA, studentB})
		return finalizeErr
	})
	if err = finalizeLock.Rollback(ctx); err != nil {
		t.Fatal(err)
	}

	// Assert the SQL that actually reached PostgreSQL still carries the
	// intended lock modes and the batched question inserts.
	for _, label := range []string{"UpsertAnswer", "VotePoll", "RaiseHand", "SaveWhiteboard"} {
		sqls := tracer.statements(label)
		joined := strings.Join(sqls, "\n")
		if joined == "" {
			t.Fatalf("%s: no SQL captured", label)
		}
		if strings.Contains(joined, "FOR UPDATE") {
			t.Fatalf("%s still sent FOR UPDATE: %s", label, joined)
		}
		if !strings.Contains(joined, "FOR SHARE") {
			t.Fatalf("%s did not send FOR SHARE: %s", label, joined)
		}
	}
	if sqls := strings.Join(tracer.statements("UpsertAnswer"), "\n"); !strings.Contains(sqls, "FOR SHARE OF q,b") {
		t.Fatalf("UpsertAnswer did not lock questions/batches FOR SHARE: %s", sqls)
	}
	for _, label := range []string{"StartSession", "PublishQuestion", "CreatePoll", "RevealQuestion", "ConfigureCompetition", "EndCompetition", "ClosePoll", "EndBatch", "FinalizeSession", "AppendBatch"} {
		sqls := tracer.statements(label)
		joined := strings.Join(sqls, "\n")
		if joined == "" {
			t.Fatalf("%s: no SQL captured", label)
		}
		if strings.Contains(joined, "FOR SHARE") {
			t.Fatalf("%s unexpectedly sent FOR SHARE: %s", label, joined)
		}
		if !strings.Contains(joined, "FOR UPDATE") {
			t.Fatalf("%s lost its FOR UPDATE lock: %s", label, joined)
		}
	}
	if sqls := strings.Join(tracer.statements("PublishQuestion"), "\n"); !strings.Contains(sqls, "FOR UPDATE OF q,b") {
		t.Fatalf("PublishQuestion did not lock questions/batches FOR UPDATE: %s", sqls)
	}
	if sqls := strings.Join(tracer.statements("RevealQuestion"), "\n"); !strings.Contains(sqls, "FOR UPDATE OF q") {
		t.Fatalf("RevealQuestion did not lock the question FOR UPDATE: %s", sqls)
	}
	for _, label := range []string{"ConfigureCompetition", "EndCompetition", "ClosePoll"} {
		joined := strings.Join(tracer.statements(label), "\n")
		if strings.Count(joined, "FOR UPDATE") < 2 {
			t.Fatalf("%s expected session and batch FOR UPDATE locks: %s", label, joined)
		}
	}
	for _, label := range []string{"CreateSession", "AppendBatch"} {
		inserts := 0
		var insertSQL string
		for _, sql := range tracer.statements(label) {
			if strings.Contains(sql, "INSERT INTO classroom_questions") {
				inserts++
				insertSQL = sql
			}
		}
		if inserts != 1 {
			t.Fatalf("%s sent %d classroom_questions inserts, want exactly 1 batched insert", label, inserts)
		}
		if !strings.Contains(insertSQL, "unnest(") {
			t.Fatalf("%s question insert is not an unnest batch: %s", label, insertSQL)
		}
	}
}
