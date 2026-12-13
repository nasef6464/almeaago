package postgres

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// Smart-class slice: starting a batch session publishes the first batch,
// appending a batch during a live batch session publishes it immediately,
// and competition standings stay locked until the teacher ends it.
func TestSmartClassBatchPublishAndCompetitionLockPostgresIntegration(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	teacherID, studentID := newTestUUID(), newTestUUID()
	schoolID, classID := newTestUUID(), newTestUUID()
	pathID, subjectID, skillID := newTestUUID(), newTestUUID(), newTestUUID()
	questionIDs := make([]string, 6)
	for i := range questionIDs {
		questionIDs[i] = newTestUUID()
	}

	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_responses WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_participants WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `UPDATE classroom_sessions SET active_batch_id=NULL,active_question_ordinal=NULL WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_questions WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_batches WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_sessions WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_skill_links WHERE question_id=ANY($1::uuid[])`, questionIDs)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_options WHERE question_id=ANY($1::uuid[])`, questionIDs)
		if cleanTx, err := pool.Begin(cleanCtx); err == nil {
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM question_versions WHERE question_id=ANY($1::uuid[])`, questionIDs)
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM questions WHERE id=ANY($1::uuid[])`, questionIDs)
			_ = cleanTx.Commit(cleanCtx)
		}
		_, _ = pool.Exec(cleanCtx, `DELETE FROM skills WHERE id=$1::uuid`, skillID)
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
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'معلم الحصة','hash','active')`, []any{teacherID, "sc-t-" + teacherID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'طالب الحصة','hash','active')`, []any{studentID, "sc-s-" + studentID + "@test.local"}},
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة الحصة','active')`, []any{schoolID, "SC-" + schoolID[:8]}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'فصل الحصة','active')`, []any{classID, schoolID, "SCC-" + classID[:8]}},
		{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,$2,'مسار','active')`, []any{pathID, "SCP-" + pathID[:8]}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'رياضيات','active')`, []any{subjectID, pathID, "SCS-" + subjectID[:8]}},
		{`INSERT INTO skills(id,subject_id,code,name,kind,sort_order) VALUES($1::uuid,$2::uuid,$3,'الأعداد والعمليات','main',1)`, []any{skillID, subjectID, "SCK-" + skillID[:8]}},
	}
	for i, questionID := range questionIDs {
		seed = append(seed,
			struct {
				sql  string
				args []any
			}{`INSERT INTO questions(id,question_code,current_version,workflow_status,subject_id) VALUES($1::uuid,$2,1,'approved',$3::uuid)`,
				[]any{questionID, fmt.Sprintf("SCQ-%s-%d", questionID[:8], i), subjectID}},
			struct {
				sql  string
				args []any
			}{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1::uuid,1,'mcq',$2,1,'شرح')`,
				[]any{questionID, fmt.Sprintf("سؤال %d", i+1)}},
			struct {
				sql  string
				args []any
			}{`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'أ'),($1::uuid,1,1,'ب')`,
				[]any{questionID}},
			struct {
				sql  string
				args []any
			}{`INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES($1::uuid,$2::uuid,'main')`,
				[]any{questionID, skillID}},
		)
	}
	seedTx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, step := range seed {
		if _, err := seedTx.Exec(ctx, step.sql, step.args...); err != nil {
			_ = seedTx.Rollback(ctx)
			t.Fatalf("seed failed (%s): %v", step.sql, err)
		}
	}
	if err := seedTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}

	repo := New(pool, operationsrepo.NewAuditWriter())
	pinHash := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	refs := func(ids []string) []realtime.QuestionRef {
		out := make([]realtime.QuestionRef, 0, len(ids))
		for _, id := range ids {
			out = append(out, realtime.QuestionRef{ID: id, Version: 1})
		}
		return out
	}

	// Batch session: start publishes the first batch with no extra publish.
	sess, err := repo.CreateSession(ctx, realtime.CreateRecord{
		ActorUserID: teacherID, SchoolID: schoolID, ClassID: classID, SubjectID: subjectID,
		TeacherID: teacherID, PublishedMode: realtime.PublishedBatch, PINHash: pinHash,
		PINExpiresAt: time.Now().UTC().Add(30 * time.Minute), Questions: refs(questionIDs[:3]),
	})
	if err != nil {
		t.Fatal(err)
	}
	started, err := repo.StartSession(ctx, sess.ID, teacherID, sess.Revision)
	if err != nil {
		t.Fatal(err)
	}
	if started.ActiveBatchID == "" || started.ActiveQuestionOrdinal == nil || *started.ActiveQuestionOrdinal != 0 {
		t.Fatalf("start did not activate first batch: %+v", started)
	}
	pinned, err := repo.SessionQuestions(ctx, sess.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range pinned {
		if item.PublishedAt == nil {
			t.Fatalf("question %d unpublished after batch start", item.Ordinal)
		}
	}

	// Append during the live batch session: published immediately, active
	// batch moves, earlier questions stay published.
	batch, err := repo.AppendBatch(ctx, realtime.AppendBatchRecord{
		ActorUserID: teacherID, SessionID: sess.ID, Label: "دفعة ثانية",
		Questions: refs(questionIDs[3:5]),
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(batch.Questions) != 2 {
		t.Fatalf("appended batch questions = %d, want 2", len(batch.Questions))
	}
	for _, item := range batch.Questions {
		if item.PublishedAt == nil {
			t.Fatalf("appended question %d not published immediately", item.Ordinal)
		}
	}
	after, err := repo.GetSession(ctx, sess.ID)
	if err != nil {
		t.Fatal(err)
	}
	if after.ActiveBatchID != batch.ID {
		t.Fatalf("active batch = %q, want appended %q", after.ActiveBatchID, batch.ID)
	}
	pinned, err = repo.SessionQuestions(ctx, sess.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(pinned) != 5 {
		t.Fatalf("pinned = %d, want 5", len(pinned))
	}
	for _, item := range pinned {
		if item.PublishedAt == nil {
			t.Fatalf("question %d lost publication after append", item.Ordinal)
		}
	}

	// Competition standings locked while running, revealed after teacher ends it.
	if _, err = repo.JoinSession(ctx, sess.ID, studentID, "pin"); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.ConfigureCompetition(ctx, sess.ID, teacherID, 120); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.UpsertAnswer(ctx, sess.ID, studentID, 3, 1, true); err != nil {
		t.Fatal(err)
	}
	comp, err := repo.Competition(ctx, sess.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(comp.Leaderboard) != 0 {
		t.Fatalf("leaderboard leaked while running: %+v", comp.Leaderboard)
	}
	if comp.ParticipantCount != 1 {
		t.Fatalf("respondent count = %d, want 1", comp.ParticipantCount)
	}
	if _, err = repo.EndCompetition(ctx, sess.ID, teacherID); err != nil {
		t.Fatal(err)
	}
	comp, err = repo.Competition(ctx, sess.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(comp.Leaderboard) != 1 || comp.Leaderboard[0].StudentName != "طالب الحصة" {
		t.Fatalf("leaderboard not revealed after end: %+v", comp.Leaderboard)
	}

	if _, err = repo.FinalizeSession(ctx, sess.ID, teacherID, []string{studentID}); err != nil {
		t.Fatal(err)
	}

	// Single mode keeps manual stepping: start alone publishes nothing.
	single, err := repo.CreateSession(ctx, realtime.CreateRecord{
		ActorUserID: teacherID, SchoolID: schoolID, ClassID: classID, SubjectID: subjectID,
		TeacherID: teacherID, PublishedMode: realtime.PublishedSingle, PINHash: pinHash,
		PINExpiresAt: time.Now().UTC().Add(30 * time.Minute), Questions: refs(questionIDs[5:]),
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = repo.StartSession(ctx, single.ID, teacherID, single.Revision); err != nil {
		t.Fatal(err)
	}
	pinned, err = repo.SessionQuestions(ctx, single.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(pinned) != 1 || pinned[0].PublishedAt != nil {
		t.Fatalf("single mode auto-published on start: %+v", pinned)
	}
}
