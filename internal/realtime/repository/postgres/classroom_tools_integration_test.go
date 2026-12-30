package postgres

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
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
	secondStudentID := newTestUUID()
	foreignStudentID := newTestUUID()
	adminNoPermID := newTestUUID()
	adminWithPermID := newTestUUID()
	adminNoPermMembershipID := newTestUUID()
	adminWithPermMembershipID := newTestUUID()
	schoolID := newTestUUID()
	schoolBID := newTestUUID()
	contractID := newTestUUID()
	classID := newTestUUID()
	classBID := newTestUUID()
	pathID := newTestUUID()
	subjectID := newTestUUID()
	skillID := newTestUUID()
	questionID := newTestUUID()
	qCode := "Q-M4-" + newTestUUID()[:8]

	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_remedial_schedules WHERE school_id IN ($1::uuid,$2::uuid)`, schoolID, schoolBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_report_snapshots WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_poll_votes WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_polls WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_hand_raises WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_whiteboards WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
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
		_, _ = pool.Exec(cleanCtx, `DELETE FROM teaching_assignments WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_contract_modules WHERE contract_id=$1::uuid`, contractID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_contracts WHERE id=$1::uuid`, contractID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM skills WHERE id=$1::uuid`, skillID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM subjects WHERE id=$1::uuid`, subjectID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM paths WHERE id=$1::uuid`, pathID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM class_memberships WHERE class_id IN ($1::uuid,$2::uuid)`, classID, classBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_membership_permissions WHERE membership_id IN ($1::uuid,$2::uuid)`, adminNoPermMembershipID, adminWithPermMembershipID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_memberships WHERE school_id IN ($1::uuid,$2::uuid)`, schoolID, schoolBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classes WHERE id IN ($1::uuid,$2::uuid)`, classID, classBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM schools WHERE id IN ($1::uuid,$2::uuid)`, schoolID, schoolBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM users WHERE id IN ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::uuid)`, teacherID, studentID, foreignStudentID, adminNoPermID, adminWithPermID, secondStudentID)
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
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'طالب ثان','hash','active')`, []any{secondStudentID, "s2-" + secondStudentID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'سارة','hash','active')`, []any{studentID, "s-" + studentID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'طالب مدرسة أخرى','hash','active')`, []any{foreignStudentID, "fs-" + foreignStudentID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'مدير بلا صلاحية','hash','active')`, []any{adminNoPermID, "an-" + adminNoPermID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'مدير بصلاحية','hash','active')`, []any{adminWithPermID, "aw-" + adminWithPermID + "@test.local"}},
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة الاختبار','active')`, []any{schoolID, "SCH-" + schoolID[:8]}},
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة أخرى','active')`, []any{schoolBID, "SCHB-" + schoolBID[:8]}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'الأول أ','active')`, []any{classID, schoolID, "CLS-" + classID[:8]}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'الثاني ب','active')`, []any{classBID, schoolBID, "CLSB-" + classBID[:8]}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'teacher','active')`, []any{schoolID, teacherID}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active')`, []any{schoolID, studentID}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active')`, []any{schoolBID, foreignStudentID}},
		{`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,$3::uuid,'school_admin','active')`, []any{adminNoPermMembershipID, schoolID, adminNoPermID}},
		{`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,$3::uuid,'school_admin','active')`, []any{adminWithPermMembershipID, schoolID, adminWithPermID}},
		{`INSERT INTO school_membership_permissions(membership_id,permission) VALUES($1::uuid,'SCHOOL_SMART_CLASSROOM_VIEW')`, []any{adminWithPermMembershipID}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{classID, studentID}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{classBID, foreignStudentID}},
		{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,$2,'مسار','active')`, []any{pathID, "P-" + pathID[:8]}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'رياضيات','active')`, []any{subjectID, pathID, "SUB-" + subjectID[:8]}},
		{`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status) VALUES($1,$2,$3,$4,'active')`, []any{schoolID, teacherID, classID, subjectID}},
		{`INSERT INTO school_contracts(id,school_id,status) VALUES($1,$2,'active')`, []any{contractID, schoolID}},
		{`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SMART_CLASSROOM',true)`, []any{contractID}},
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

	// Expired poll vote must fail with ErrConflict; active poll left open must be closed on FinalizeSession
	expPoll, err := repo.CreatePoll(ctx, realtime.CreatePollRecord{
		ActorUserID: teacherID, SessionID: sess.ID, Type: realtime.PollOptions2,
		Prompt: "تصويت مؤقت", Options: []string{"أ", "ب"}, TimeLimitSeconds: 10,
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `UPDATE classroom_polls SET started_at=now() - interval '30 seconds' WHERE id=$1::uuid`, expPoll.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.VotePoll(ctx, sess.ID, expPoll.ID, studentID, 0); !errors.Is(err, realtime.ErrConflict) {
		t.Fatalf("expected ErrConflict for expired poll vote, got %v", err)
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

	// Remedial schedule persistence & integrity checks
	if _, err = repo.CreateRemedialSchedule(ctx, realtime.CreateRemedialScheduleRecord{
		SourceSessionID: sess.ID, SchoolID: schoolID, ClassID: classID, SubjectID: subjectID,
		TeacherID: teacherID, SkillID: newTestUUID(), SkillName: "غير موجودة",
		Title: "حصة مهارة غير موجودة", ScheduledAt: time.Now().UTC().Add(24 * time.Hour),
		DurationMinutes: 45, Provider: realtime.RemedialInternal, TargetStudentIDs: []string{studentID},
	}); !errors.Is(err, realtime.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for non-existent skillId, got %v", err)
	}
	if _, err = repo.CreateRemedialSchedule(ctx, realtime.CreateRemedialScheduleRecord{
		SourceSessionID: sess.ID, SchoolID: schoolID, ClassID: classID, SubjectID: subjectID,
		TeacherID: teacherID, SkillID: skillID, SkillName: "مهارة الجبر",
		Title: "حصة طالب من مدرسة أخرى", ScheduledAt: time.Now().UTC().Add(24 * time.Hour),
		DurationMinutes: 45, Provider: realtime.RemedialInternal, TargetStudentIDs: []string{foreignStudentID},
	}); !errors.Is(err, realtime.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for cross-school targetStudentIds, got %v", err)
	}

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
	noPermSchedules, err := repo.ListSchoolAdminRemedialSchedules(ctx, adminNoPermID, "", "", 10)
	if err != nil || len(noPermSchedules) != 0 {
		t.Fatalf("expected empty remedial schedules for school_admin without SCHOOL_SMART_CLASSROOM_VIEW, got %#v err=%v", noPermSchedules, err)
	}
	withPermSchedules, err := repo.ListSchoolAdminRemedialSchedules(ctx, adminWithPermID, "", "", 10)
	if err != nil || len(withPermSchedules) != 1 {
		t.Fatalf("expected 1 remedial schedule for school_admin with SCHOOL_SMART_CLASSROOM_VIEW, got %#v err=%v", withPermSchedules, err)
	}
	noPermSessions, err := repo.ListSchoolAdminSessions(ctx, adminNoPermID, "", 10)
	if err != nil || len(noPermSessions) != 0 {
		t.Fatalf("expected empty sessions for school_admin without SCHOOL_SMART_CLASSROOM_VIEW, got %#v err=%v", noPermSessions, err)
	}
	withPermSessions, err := repo.ListSchoolAdminSessions(ctx, adminWithPermID, "", 10)
	if err != nil || len(withPermSessions) != 1 {
		t.Fatalf("expected 1 session for school_admin with SCHOOL_SMART_CLASSROOM_VIEW, got %#v err=%v", withPermSessions, err)
	}

	// Add another actual participant who did not answer.
	if _, err = pool.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active');`, schoolID, secondStudentID); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active')`, classID, secondStudentID); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.JoinSession(ctx, sess.ID, secondStudentID, "qr"); err != nil {
		t.Fatal(err)
	}
	progress, err := repo.ProjectorProgress(ctx, sess.ID)
	if err != nil || len(progress) != 2 {
		t.Fatalf("expected two joined students on projector: %v %+v", err, progress)
	}
	for _, row := range progress {
		want := 0
		if row.StudentID == studentID {
			want = 1
		}
		if row.Answered != want || row.Expected != 1 {
			t.Fatalf("board must show only progress: %+v", row)
		}
	}
	// FinalizeSession closes active polls and enriches report with skillIds & studentName
	// A learner who answered before leaving the class remains historical evidence.
	if _, err = pool.Exec(ctx, `UPDATE class_memberships SET status='inactive' WHERE class_id=$1::uuid AND user_id=$2::uuid`, classID, studentID); err != nil {
		t.Fatal(err)
	}
	reportSnap, err := repo.FinalizeSession(ctx, sess.ID, teacherID, []string{secondStudentID})
	if err != nil {
		t.Fatal(err)
	}
	activeAfterEnd, err := repo.GetActivePoll(ctx, sess.ID, studentID)
	if err != nil || activeAfterEnd != nil {
		t.Fatalf("expected nil active poll after FinalizeSession, got %#v err=%v", activeAfterEnd, err)
	}
	var reportData struct {
		StudentResponses []struct {
			StudentID           string `json:"studentId"`
			Ordinal             int    `json:"ordinal"`
			SelectedOptionIndex int    `json:"selectedOptionIndex"`
			Correct             bool   `json:"correct"`
		} `json:"studentResponses"`
		Attendance []struct {
			StudentID   string `json:"studentId"`
			StudentName string `json:"studentName"`
		} `json:"attendance"`
		Questions []struct {
			SkillIDs                      []string `json:"skillIds"`
			Answered, Correct, Unanswered int
		} `json:"questions"`
	}
	if err = json.Unmarshal(reportSnap.Snapshot, &reportData); err != nil {
		t.Fatal(err)
	}
	if len(reportData.Attendance) != 2 || reportData.Attendance[1].StudentName != "سارة" {
		t.Fatalf("expected studentName 'سارة' in report attendance, got %#v", reportData.Attendance)
	}
	if len(reportData.Questions) != 1 || len(reportData.Questions[0].SkillIDs) != 1 || reportData.Questions[0].SkillIDs[0] != skillID {
		t.Fatalf("expected skillIds [%s] in report questions, got %#v", skillID, reportData.Questions)
	}

	if q := reportData.Questions[0]; q.Answered != 1 || q.Correct != 1 || q.Unanswered != 0 {
		t.Fatalf("late join before end but after publication must not count as missed opportunity: %+v", q)
	}
	if len(reportData.StudentResponses) != 1 || reportData.StudentResponses[0].StudentID != studentID || reportData.StudentResponses[0].SelectedOptionIndex != 1 || !reportData.StudentResponses[0].Correct {
		t.Fatalf("report must retain actual individual response, not invent a response for the second student: %#v", reportData.StudentResponses)
	}

	period, err := repo.PeriodReport(ctx, realtime.PeriodReportFilter{ActorID: teacherID, Role: "teacher", SchoolID: schoolID, Days: 30, Page: 1})
	if err != nil || len(period.Rows) != 2 {
		t.Fatalf("period report missing student rows: %v %+v", err, period)
	}
	for _, row := range period.Rows {
		if row.StudentID == studentID && (row.Answered != 1 || row.Correct != 1 || row.Sessions != 1 || row.Unanswered != 0) {
			t.Fatalf("wrong long-term evidence: %+v", row)
		}
		if row.StudentID == secondStudentID && (row.Answered != 0 || row.Correct != 0 || row.Unanswered != 0) {
			t.Fatalf("late student false evidence: %+v", row)
		}
	}
	period, err = repo.PeriodReport(ctx, realtime.PeriodReportFilter{ActorID: adminNoPermID, Role: "school_admin", SchoolID: schoolID, Days: 30, Page: 1})
	if err != nil || len(period.Rows) != 0 {
		t.Fatalf("period report leaked unauthorized school rows: %v %+v", err, period)
	}
	// Historical aggregate-only snapshots preserve attendance and must never
	// manufacture individual answers; 45-day evidence belongs only to 60 days.
	var legacyID string
	err = pool.QueryRow(ctx, `INSERT INTO classroom_sessions(school_id,class_id,teacher_id,subject_id,status,pin_hash,pin_expires_at,started_at,ended_at)
	VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,'ended',repeat('a',64),now()-interval '45 days',
	now()-interval '45 days 1 hour',now()-interval '45 days') RETURNING id::text`, schoolID, classID, teacherID, subjectID).Scan(&legacyID)
	if err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `INSERT INTO classroom_report_snapshots(session_id,finalized_at,snapshot)
	VALUES($1::uuid,now()-interval '45 days',jsonb_build_object('attendance',jsonb_build_array(
	jsonb_build_object('studentId',$2::text,'studentName','سارة','joinedAt',now()-interval '45 days 1 hour')),
	'questions',jsonb_build_array(jsonb_build_object('ordinal',0,'publishedAt',now()-interval '45 days','answered',1,'correct',1))))`, legacyID, studentID)
	if err != nil {
		t.Fatal(err)
	}
	for _, days := range []int{30, 60} {
		period, err = repo.PeriodReport(ctx, realtime.PeriodReportFilter{ActorID: teacherID, Role: "teacher", SchoolID: schoolID, Days: days, Page: 1})
		if err != nil || len(period.Rows) != 2 {
			t.Fatalf("period days=%d: %v %+v", days, err, period)
		}
		for _, row := range period.Rows {
			if row.StudentID != studentID {
				continue
			}
			wantSessions := 1
			if days == 60 {
				wantSessions = 2
			}
			if row.Sessions != wantSessions || row.EvidenceSessions != 1 || row.Answered != 1 || row.Correct != 1 || row.Unanswered != 0 {
				t.Fatalf("old snapshot must contribute attendance only days=%d row=%+v", days, row)
			}
		}
	}
	// The archive is independently paginated, not a filter on the latest 50.
	for _, tc := range []struct{ days, count int }{{30, 1}, {60, 2}} {
		h, err := repo.StaffSessionHistory(ctx, realtime.SessionHistoryFilter{ActorID: teacherID, Role: "teacher", SchoolID: schoolID, ClassID: classID, SubjectID: subjectID, Days: tc.days, Page: 1})
		if err != nil || len(h.Sessions) != tc.count || h.Sessions[0].ID != sess.ID {
			t.Fatalf("archive days=%d count=%d: %v %+v", tc.days, tc.count, err, h)
		}
	}
	denied, err := repo.StaffSessionHistory(ctx, realtime.SessionHistoryFilter{ActorID: foreignStudentID, Role: "teacher", SchoolID: schoolID, Page: 1})
	if err != nil || len(denied.Sessions) != 0 {
		t.Fatalf("foreign instructor archive leaked: %+v %v", denied, err)
	}
	if _, err = pool.Exec(ctx, `INSERT INTO classroom_sessions(school_id,class_id,teacher_id,subject_id,status,pin_hash,pin_expires_at,started_at,ended_at)
    SELECT $1::uuid,$2::uuid,$3::uuid,$4::uuid,'ended',repeat('b',64),now()-interval '2 days',now()-interval '2 days 1 hour',now()-interval '2 days'+n*interval '1 minute' FROM generate_series(1,25) n`, schoolID, classID, teacherID, subjectID); err != nil {
		t.Fatal(err)
	}
	first, err := repo.StaffSessionHistory(ctx, realtime.SessionHistoryFilter{ActorID: teacherID, Role: "teacher", SchoolID: schoolID, Page: 1})
	if err != nil || len(first.Sessions) != 25 || !first.HasMore {
		t.Fatalf("archive first page: %v %+v", err, first)
	}
	second, err := repo.StaffSessionHistory(ctx, realtime.SessionHistoryFilter{ActorID: teacherID, Role: "teacher", SchoolID: schoolID, Page: 2})
	if err != nil || len(second.Sessions) != 2 || second.HasMore {
		t.Fatalf("archive second page: %v %+v", err, second)
	}
	if first.Sessions[0].ID != sess.ID || second.Sessions[1].ID != legacyID {
		t.Fatal("archive order and historical sessions incorrect")
	}
	// Evidence-only archive must use saved final snapshots, not status alone.
	for _, tc := range []struct{ days, count int }{{0, 2}, {30, 1}, {60, 2}} {
		h, err := repo.StaffSessionHistory(ctx, realtime.SessionHistoryFilter{ActorID: teacherID, Role: "teacher", SchoolID: schoolID, ClassID: classID, SubjectID: subjectID, Days: tc.days, Page: 1, EvidenceOnly: true})
		if err != nil || len(h.Sessions) != tc.count || h.HasMore || h.Sessions[0].ID != sess.ID {
			t.Fatalf("saved snapshot filter days=%d expected=%d got=%+v err=%v", tc.days, tc.count, h, err)
		}
		if tc.count == 2 && h.Sessions[1].ID != legacyID {
			t.Fatal("legacy saved report must be listed without claiming witness eligibility")
		}
	}
	empty, err := repo.StaffSessionHistory(ctx, realtime.SessionHistoryFilter{ActorID: foreignStudentID, Role: "teacher", SchoolID: schoolID, Page: 1, EvidenceOnly: true})
	if err != nil || len(empty.Sessions) != 0 {
		t.Fatalf("outside instructor saved evidence: %+v %v", empty, err)
	}
	empty, err = repo.StaffSessionHistory(ctx, realtime.SessionHistoryFilter{ActorID: teacherID, Role: "teacher", SchoolID: schoolBID, Page: 1, EvidenceOnly: true})
	if err != nil || len(empty.Sessions) != 0 {
		t.Fatalf("other school saved evidence: %+v %v", empty, err)
	}
	// More saved reports than a single page: filtering must occur before LIMIT.
	if _, err = pool.Exec(ctx, `WITH ended AS (
		INSERT INTO classroom_sessions(school_id,class_id,teacher_id,subject_id,status,pin_hash,pin_expires_at,started_at,ended_at)
		SELECT $1::uuid,$2::uuid,$3::uuid,$4::uuid,'ended',repeat('c',64),now()-interval '1 day',now()-interval '1 day 1 hour',now()-interval '1 day'+n*interval '1 minute'
		FROM generate_series(1,26) n RETURNING id,ended_at
	) INSERT INTO classroom_report_snapshots(session_id,finalized_at,snapshot) SELECT id,ended_at,'{}'::jsonb FROM ended`, schoolID, classID, teacherID, subjectID); err != nil {
		t.Fatal(err)
	}
	filter := realtime.SessionHistoryFilter{ActorID: teacherID, Role: "teacher", SchoolID: schoolID, Page: 1, EvidenceOnly: true}
	savedFirst, err := repo.StaffSessionHistory(ctx, filter)
	if err != nil || len(savedFirst.Sessions) != 25 || !savedFirst.HasMore {
		t.Fatalf("saved first page: %v %+v", err, savedFirst)
	}
	filter.Page = 2
	savedSecond, err := repo.StaffSessionHistory(ctx, filter)
	if err != nil || len(savedSecond.Sessions) != 3 || savedSecond.HasMore {
		t.Fatalf("saved second page: %v %+v", err, savedSecond)
	}
	seen := map[string]bool{}
	for _, session := range append(savedFirst.Sessions, savedSecond.Sessions...) {
		if seen[session.ID] {
			t.Fatal("duplicate saved archive row")
		}
		seen[session.ID] = true
	}
	if !seen[sess.ID] || !seen[legacyID] {
		t.Fatal("lost original snapshots in saved archive")
	}
	t.Log("ACTUAL_SAVED_CLASSROOM_REPORT_HISTORY_FILTER")
	// xAPI synthesis
	stmts, err := repo.SynthesizeXAPIStatements(ctx, sess.ID)
	if err != nil || len(stmts) < 4 {
		t.Fatalf("expected >=4 synthesized xAPI statements (join, answer, hand, complete), got %d err=%v", len(stmts), err)
	}
	var _ operations.AuditEvent
}
