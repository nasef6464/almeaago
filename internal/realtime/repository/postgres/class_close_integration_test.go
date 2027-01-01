package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// Covers the class-close batch against a real migrated PostgreSQL:
// idempotent create replay, active-PIN collision, stale live auto-close on
// start, competition reopen rejection and ranking after batch end.
func TestClassClosePostgresIntegration(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	teacherID, studentID := newTestUUID(), newTestUUID()
	schoolID, classID := newTestUUID(), newTestUUID()
	pathID, subjectID, questionID := newTestUUID(), newTestUUID(), newTestUUID()
	contractID := newTestUUID()

	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cleanCancel()
		for _, sql := range []string{
			`DELETE FROM classroom_report_snapshots WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`,
			`DELETE FROM classroom_responses WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`,
			`DELETE FROM classroom_participants WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`,
			`UPDATE classroom_sessions SET active_batch_id=NULL,active_question_ordinal=NULL WHERE school_id=$1::uuid`,
			`DELETE FROM classroom_questions WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`,
			`DELETE FROM classroom_batches WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`,
			`DELETE FROM classroom_sessions WHERE school_id=$1::uuid`,
		} {
			_, _ = pool.Exec(cleanCtx, sql, schoolID)
		}
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_options WHERE question_id=$1::uuid`, questionID)
		if tx, txErr := pool.Begin(cleanCtx); txErr == nil {
			_, _ = tx.Exec(cleanCtx, `DELETE FROM question_versions WHERE question_id=$1::uuid`, questionID)
			_, _ = tx.Exec(cleanCtx, `DELETE FROM questions WHERE id=$1::uuid`, questionID)
			_ = tx.Commit(cleanCtx)
		}
		_, _ = pool.Exec(cleanCtx, `DELETE FROM teaching_assignments WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_contract_modules WHERE contract_id=$1::uuid`, contractID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_contracts WHERE id=$1::uuid`, contractID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM subjects WHERE id=$1::uuid`, subjectID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM paths WHERE id=$1::uuid`, pathID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM class_memberships WHERE class_id=$1::uuid`, classID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_memberships WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classes WHERE id=$1::uuid`, classID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM schools WHERE id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM users WHERE id IN ($1::uuid,$2::uuid)`, teacherID, studentID)
	})

	seed := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'معلم','hash','active')`, []any{teacherID, "cc-t-" + teacherID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'طالب','hash','active')`, []any{studentID, "cc-s-" + studentID + "@test.local"}},
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة','active')`, []any{schoolID, "CC-" + schoolID[:8]}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'فصل','active')`, []any{classID, schoolID, "CCC-" + classID[:8]}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'teacher','active')`, []any{schoolID, teacherID}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active')`, []any{schoolID, studentID}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{classID, studentID}},
		{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,$2,'مسار','active')`, []any{pathID, "CCP-" + pathID[:8]}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'رياضيات','active')`, []any{subjectID, pathID, "CCS-" + subjectID[:8]}},
		{`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status) VALUES($1,$2,$3,$4,'active')`, []any{schoolID, teacherID, classID, subjectID}},
		{`INSERT INTO school_contracts(id,school_id,status) VALUES($1,$2,'active')`, []any{contractID, schoolID}},
		{`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SMART_CLASSROOM',true)`, []any{contractID}},
		{`INSERT INTO questions(id,question_code,current_version,workflow_status,subject_id) VALUES($1::uuid,$2,1,'approved',$3::uuid)`, []any{questionID, "CCQ-" + questionID[:8], subjectID}},
		{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1::uuid,1,'mcq','2+2=?',1,'4')`, []any{questionID}},
		{`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'3'),($1::uuid,1,1,'4')`, []any{questionID}},
	}
	seedTx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, step := range seed {
		if _, err := seedTx.Exec(ctx, step.sql, step.args...); err != nil {
			_ = seedTx.Rollback(ctx)
			t.Fatalf("seed %s: %v", step.sql, err)
		}
	}
	if err := seedTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}

	repo := New(pool, operationsrepo.NewAuditWriter())
	hash := func(c string) string {
		sum := sha256.Sum256([]byte(teacherID + c))
		return hex.EncodeToString(sum[:])
	}
	record := func(key, fingerprint, pinHash string) realtime.CreateRecord {
		return realtime.CreateRecord{
			ActorUserID: teacherID, IdempotencyKey: key, RequestFingerprint: fingerprint,
			SchoolID: schoolID, ClassID: classID, SubjectID: subjectID, TeacherID: teacherID,
			PublishedMode: realtime.PublishedBatch, PINHash: pinHash,
			PINExpiresAt: time.Now().UTC().Add(30 * time.Minute),
			Questions:    []realtime.QuestionRef{{ID: questionID, Version: 1}},
		}
	}
	key1 := newTestUUID()
	first, err := repo.CreateSession(ctx, record(key1, hash("a"), hash("1")))
	if err != nil {
		t.Fatal(err)
	}
	// Replay: same key+fingerprint, fresh PIN hash rotates on the draft.
	replay, err := repo.CreateSession(ctx, record(key1, hash("a"), hash("2")))
	if err != nil {
		t.Fatal(err)
	}
	if replay.ID != first.ID || !replay.CreateReplayed {
		t.Fatalf("replay must return same session marked replayed: %+v vs %+v", replay, first)
	}
	var storedHash string
	if err := pool.QueryRow(ctx, `SELECT pin_hash FROM classroom_sessions WHERE id=$1::uuid`, first.ID).Scan(&storedHash); err != nil {
		t.Fatal(err)
	}
	if storedHash != hash("2") {
		t.Fatalf("draft replay must rotate PIN hash, got %s", storedHash)
	}
	// Same key, different payload: conflict, no silent reuse.
	if _, err := repo.CreateSession(ctx, record(key1, hash("b"), hash("3"))); !errors.Is(err, realtime.ErrConflict) {
		t.Fatalf("fingerprint mismatch must conflict, got %v", err)
	}
	// PIN collision with another active session is its own error.
	if _, err := repo.CreateSession(ctx, record(newTestUUID(), hash("c"), hash("2"))); !errors.Is(err, realtime.ErrPINCollision) {
		t.Fatalf("active PIN collision must be ErrPINCollision, got %v", err)
	}

	// Competition: publish, answer, run, end, reopen must conflict, and the
	// ranking must survive ending the batch.
	if _, err := repo.StartSession(ctx, first.ID, teacherID, 0); err != nil {
		t.Fatal(err)
	}
	started, err := repo.PublishQuestion(ctx, first.ID, teacherID, 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := repo.JoinSession(ctx, first.ID, studentID, "dashboard_cta"); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.ConfigureCompetition(ctx, first.ID, teacherID, 60); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.UpsertAnswer(ctx, first.ID, studentID, 0, 1, true); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.EndCompetition(ctx, first.ID, teacherID); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.ConfigureCompetition(ctx, first.ID, teacherID, 60); !errors.Is(err, realtime.ErrConflict) {
		t.Fatalf("reopening a finished competition must conflict, got %v", err)
	}
	if _, err := repo.EndBatch(ctx, first.ID, started.ActiveBatchID, teacherID); err != nil {
		t.Fatal(err)
	}
	competition, err := repo.Competition(ctx, first.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(competition.Leaderboard) != 1 || competition.Leaderboard[0].Correct != 1 {
		t.Fatalf("ranking must survive batch end: %+v", competition)
	}

	// Forgotten live session: backdate PIN expiry + inactivity, then starting
	// a new session for the same class auto-closes it with a report.
	if _, err := pool.Exec(ctx, `
		UPDATE classroom_sessions
		SET pin_expires_at=now()-interval '1 hour', updated_at=now()-interval '2 hours'
		WHERE id=$1::uuid`, first.ID); err != nil {
		t.Fatal(err)
	}
	second, err := repo.CreateSession(ctx, record(newTestUUID(), hash("d"), hash("4")))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := repo.StartSession(ctx, second.ID, teacherID, 0); err != nil {
		t.Fatalf("starting after stale live must succeed: %v", err)
	}
	stale, err := repo.GetSession(ctx, first.ID)
	if err != nil {
		t.Fatal(err)
	}
	if stale.Status != realtime.SessionEnded {
		t.Fatalf("stale session must be ended, got %s", stale.Status)
	}
	if _, err := repo.GetReport(ctx, first.ID); err != nil {
		t.Fatalf("stale session must keep a frozen report: %v", err)
	}
}
