package postgres

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func newTestUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func TestClassroomToolsPostgresIntegration(t *testing.T) {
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

	teacherID := newTestUUID()
	studentID := newTestUUID()
	schoolID := newTestUUID()
	classID := newTestUUID()
	pathID := newTestUUID()
	subjectID := newTestUUID()
	skillID := newTestUUID()
	questionID := newTestUUID()
	qCode := "Q-M4-" + newTestUUID()[:8]

	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_remedial_schedules WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_report_snapshots WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_responses WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_participants WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `UPDATE classroom_sessions SET active_batch_id=NULL,active_question_ordinal=NULL WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_questions WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_batches WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_sessions WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_skill_links WHERE question_id=$1::uuid`, questionID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_options WHERE question_id=$1::uuid`, questionID)
		if cleanTx, err := pool.Begin(cleanCtx); err == nil {
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM question_versions WHERE question_id=$1::uuid`, questionID)
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM questions WHERE id=$1::uuid`, questionID)
			_ = cleanTx.Commit(cleanCtx)
		}
		_, _ = pool.Exec(cleanCtx, `DELETE FROM skills WHERE id=$1::uuid`, skillID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM subjects WHERE id=$1::uuid`, subjectID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM paths WHERE id=$1::uuid`, pathID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classes WHERE id=$1::uuid`, classID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM schools WHERE id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM users WHERE id IN ($1::uuid,$2::uuid)`, teacherID, studentID)
	})

	seedTx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, step := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'معلم المئة','hash','active')`, []any{teacherID, "t-" + teacherID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'سارة','hash','active')`, []any{studentID, "s-" + studentID + "@test.local"}},
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة الاختبار','active')`, []any{schoolID, "SCH-" + schoolID[:8]}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'الأول أ','active')`, []any{classID, schoolID, "CLS-" + classID[:8]}},
		{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,$2,'مسار','active')`, []any{pathID, "P-" + pathID[:8]}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'رياضيات','active')`, []any{subjectID, pathID, "SUB-" + subjectID[:8]}},
		{`INSERT INTO skills(id,subject_id,code,name,kind,sort_order) VALUES($1::uuid,$2::uuid,$3,'مهارة الجبر','main',1)`, []any{skillID, subjectID, "SK-" + skillID[:8]}},
		{`INSERT INTO questions(id,question_code,current_version,workflow_status,subject_id) VALUES($1::uuid,$2,1,'approved',$3::uuid)`, []any{questionID, qCode, subjectID}},
		{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1::uuid,1,'mcq','2+2=?',1,'لأن 2+2=4')`, []any{questionID}},
		{`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'3'),($1::uuid,1,1,'4')`, []any{questionID}},
		{`INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES($1::uuid,$2::uuid,'main')`, []any{questionID, skillID}},
	} {
		if _, err := seedTx.Exec(ctx, step.sql, step.args...); err != nil {
			_ = seedTx.Rollback(ctx)
			t.Fatalf("seed failed (%s): %v", step.sql, err)
		}
	}
	if err := seedTx.Commit(ctx); err != nil {
		t.Fatalf("seed commit failed: %v", err)
	}

	repo := New(pool, operationsrepo.NewAuditWriter())
	pinHash := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	sess, err := repo.CreateSession(ctx, realtime.CreateRecord{
		ActorUserID:   teacherID,
		SchoolID:      schoolID,
		ClassID:       classID,
		SubjectID:     subjectID,
		TeacherID:     teacherID,
		PublishedMode: realtime.PublishedSingle,
		PINHash:       pinHash,
		PINExpiresAt:  time.Now().UTC().Add(30 * time.Minute),
		Questions:     []realtime.QuestionRef{{ID: questionID, Version: 1}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = repo.StartSession(ctx, sess.ID, teacherID, sess.Revision); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.PublishQuestion(ctx, sess.ID, teacherID, 0); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.JoinSession(ctx, sess.ID, studentID, "qr"); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.UpsertAnswer(ctx, sess.ID, studentID, 0, 1, true); err != nil {
		t.Fatal(err)
	}

	// Whiteboard persistence
	wb, err := repo.SaveWhiteboard(ctx, sess.ID, teacherID, realtime.WhiteboardDarkChalkboard, json.RawMessage(`[{"id":"el-1","tool":"pen"}]`))
	if err != nil || wb.Revision != 1 {
		t.Fatalf("SaveWhiteboard failed: %v %#v", err, wb)
	}
	gotWB, err := repo.GetWhiteboard(ctx, sess.ID)
	if err != nil || gotWB.Theme != realtime.WhiteboardDarkChalkboard {
		t.Fatalf("GetWhiteboard failed: %v %#v", err, gotWB)
	}

	// Poll persistence
	poll, err := repo.CreatePoll(ctx, realtime.CreatePollRecord{
		ActorUserID: teacherID, SessionID: sess.ID, Type: realtime.PollOptions2,
		Prompt: "هل واضح؟", Options: []string{"نعم", "لا"}, TimeLimitSeconds: 45,
	})
	if err != nil {
		t.Fatal(err)
	}
	voted, err := repo.VotePoll(ctx, sess.ID, poll.ID, studentID, 0)
	if err != nil || voted.TotalVotes != 1 || voted.Counts["0"] != 1 {
		t.Fatalf("VotePoll failed: %v %#v", err, voted)
	}
	closed, err := repo.ClosePoll(ctx, sess.ID, poll.ID, teacherID)
	if err != nil || closed.Status != realtime.PollClosed {
		t.Fatalf("ClosePoll failed: %v %#v", err, closed)
	}

	// Hand raise persistence
	if _, err = repo.RaiseHand(ctx, sess.ID, studentID); err != nil {
		t.Fatal(err)
	}
	hands, err := repo.ListRaisedHands(ctx, sess.ID)
	if err != nil || len(hands) != 1 || hands[0].StudentName != "سارة" {
		t.Fatalf("ListRaisedHands failed: %v %#v", err, hands)
	}
	if err = repo.LowerHand(ctx, sess.ID, studentID, teacherID); err != nil {
		t.Fatal(err)
	}
	handsAfter, err := repo.ListRaisedHands(ctx, sess.ID)
	if err != nil || len(handsAfter) != 0 {
		t.Fatalf("LowerHand failed: %v %#v", err, handsAfter)
	}

	// Remedial schedule persistence
	sched, err := repo.CreateRemedialSchedule(ctx, realtime.CreateRemedialScheduleRecord{
		SourceSessionID: sess.ID, SchoolID: schoolID, ClassID: classID, SubjectID: subjectID,
		TeacherID: teacherID, SkillID: skillID, SkillName: "مهارة الجبر",
		Title: "حصة دعم وتقوية: مهارة الجبر", ScheduledAt: time.Now().UTC().Add(24 * time.Hour),
		DurationMinutes: 45, Provider: realtime.RemedialInternal, TargetStudentIDs: []string{studentID},
	})
	if err != nil || sched.SkillID != skillID {
		t.Fatalf("CreateRemedialSchedule failed: %v %#v", err, sched)
	}
	list, err := repo.ListTeacherRemedialSchedules(ctx, teacherID, schoolID, sess.ID, 10)
	if err != nil || len(list) != 1 {
		t.Fatalf("ListTeacherRemedialSchedules failed: %v %#v", err, list)
	}

	// FinalizeSession enriches report with skillIds & studentName
	reportSnap, err := repo.FinalizeSession(ctx, sess.ID, teacherID, []string{studentID})
	if err != nil {
		t.Fatal(err)
	}
	var reportData struct {
		Attendance []struct {
			StudentID   string `json:"studentId"`
			StudentName string `json:"studentName"`
		} `json:"attendance"`
		Questions []struct {
			SkillIDs []string `json:"skillIds"`
		} `json:"questions"`
	}
	if err = json.Unmarshal(reportSnap.Snapshot, &reportData); err != nil {
		t.Fatal(err)
	}
	if len(reportData.Attendance) != 1 || reportData.Attendance[0].StudentName != "سارة" {
		t.Fatalf("expected studentName 'سارة' in report attendance, got %#v", reportData.Attendance)
	}
	if len(reportData.Questions) != 1 || len(reportData.Questions[0].SkillIDs) != 1 || reportData.Questions[0].SkillIDs[0] != skillID {
		t.Fatalf("expected skillIds [%s] in report questions, got %#v", skillID, reportData.Questions)
	}

	// xAPI synthesis
	stmts, err := repo.SynthesizeXAPIStatements(ctx, sess.ID)
	if err != nil || len(stmts) < 4 {
		t.Fatalf("expected >=4 synthesized xAPI statements (join, answer, hand, complete), got %d err=%v", len(stmts), err)
	}
	var _ operations.AuditEvent
}
