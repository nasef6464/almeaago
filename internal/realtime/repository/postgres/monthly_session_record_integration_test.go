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

// Monthly smart-class record: only ended classroom work for the requested
// student/month, visible to the student, linked parent, in-scope supervisor,
// and school director; other scopes are indistinguishable from not found.
func TestMonthlySessionRecordPostgresIntegration(t *testing.T) {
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

	studentID, otherStudentID := newTestUUID(), newTestUUID()
	parentID, supervisorID, otherSupervisorID, directorID, teacherID := newTestUUID(), newTestUUID(), newTestUUID(), newTestUUID(), newTestUUID()
	directorMembershipID := newTestUUID()
	schoolID, otherSchoolID := newTestUUID(), newTestUUID()
	classID, otherClassID := newTestUUID(), newTestUUID()
	pathID, subjectID := newTestUUID(), newTestUUID()
	skillAID, skillBID := newTestUUID(), newTestUUID()
	questionIDs := make([]string, 5)
	for i := range questionIDs {
		questionIDs[i] = newTestUUID()
	}
	sessionIDs := make([]string, 3)
	for i := range sessionIDs {
		sessionIDs[i] = newTestUUID()
	}
	batchIDs := make([]string, 3)
	for i := range batchIDs {
		batchIDs[i] = newTestUUID()
	}
	userIDs := []string{studentID, otherStudentID, parentID, supervisorID, otherSupervisorID, directorID, teacherID}

	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_responses WHERE session_id=ANY($1::uuid[])`, sessionIDs)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_participants WHERE session_id=ANY($1::uuid[])`, sessionIDs)
		_, _ = pool.Exec(cleanCtx, `UPDATE classroom_sessions SET active_batch_id=NULL,active_question_ordinal=NULL WHERE id=ANY($1::uuid[])`, sessionIDs)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_questions WHERE session_id=ANY($1::uuid[])`, sessionIDs)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_batches WHERE session_id=ANY($1::uuid[])`, sessionIDs)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_sessions WHERE id=ANY($1::uuid[])`, sessionIDs)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_skill_links WHERE question_id=ANY($1::uuid[])`, questionIDs)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_options WHERE question_id=ANY($1::uuid[])`, questionIDs)
		if cleanTx, err := pool.Begin(cleanCtx); err == nil {
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM question_versions WHERE question_id=ANY($1::uuid[])`, questionIDs)
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM questions WHERE id=ANY($1::uuid[])`, questionIDs)
			_ = cleanTx.Commit(cleanCtx)
		}
		_, _ = pool.Exec(cleanCtx, `DELETE FROM skills WHERE id IN ($1::uuid,$2::uuid)`, skillAID, skillBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM subjects WHERE id=$1::uuid`, subjectID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM paths WHERE id=$1::uuid`, pathID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_supervisor_scopes WHERE school_id IN ($1::uuid,$2::uuid)`, schoolID, otherSchoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM parent_student_relationships WHERE parent_user_id=$1::uuid`, parentID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM class_memberships WHERE class_id IN ($1::uuid,$2::uuid)`, classID, otherClassID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_memberships WHERE school_id IN ($1::uuid,$2::uuid)`, schoolID, otherSchoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classes WHERE id IN ($1::uuid,$2::uuid)`, classID, otherClassID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM schools WHERE id IN ($1::uuid,$2::uuid)`, schoolID, otherSchoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM users WHERE id=ANY($1::uuid[])`, userIDs)
	})

	type seedStep struct {
		sql  string
		args []any
	}
	seed := []seedStep{}
	for _, user := range []struct{ id, name string }{
		{studentID, "طالب السجل"}, {otherStudentID, "طالب آخر"}, {parentID, "ولي السجل"},
		{supervisorID, "مشرف الفصل"}, {otherSupervisorID, "مشرف آخر"}, {directorID, "مدير المدرسة"}, {teacherID, "معلم السجل"},
	} {
		seed = append(seed, seedStep{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,$3,'hash','active')`,
			[]any{user.id, "msr-" + user.id + "@test.local", user.name}})
	}
	seed = append(seed,
		seedStep{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة السجل','active'),($3::uuid,$4,'مدرسة أخرى','active')`,
			[]any{schoolID, "MSR-" + schoolID[:8], otherSchoolID, "MSO-" + otherSchoolID[:8]}},
		seedStep{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'فصل أ','active'),($4::uuid,$5::uuid,$6,'فصل ب','active')`,
			[]any{classID, schoolID, "MSRC-" + classID[:8], otherClassID, schoolID, "MSRD-" + otherClassID[:8]}},
		seedStep{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,$2,'مسار السجل','active')`, []any{pathID, "MSRP-" + pathID[:8]}},
		seedStep{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'رياضيات','active')`, []any{subjectID, pathID, "MSRS-" + subjectID[:8]}},
		seedStep{`INSERT INTO skills(id,subject_id,code,name,kind,sort_order) VALUES($1::uuid,$3::uuid,$4,'العمليات','main',1),($2::uuid,$3::uuid,$5,'الكسور','main',2)`,
			[]any{skillAID, skillBID, subjectID, "MSKA-" + skillAID[:8], "MSKB-" + skillBID[:8]}},
		seedStep{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES
			($1::uuid,$2::uuid,'student','active'),($1::uuid,$3::uuid,'supervisor','active'),
			($1::uuid,$4::uuid,'supervisor','active')`,
			[]any{schoolID, studentID, supervisorID, otherSupervisorID}},
		seedStep{`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,$3::uuid,'school_admin','active')`,
			[]any{directorMembershipID, schoolID, directorID}},
		seedStep{`INSERT INTO school_membership_permissions(membership_id,permission) VALUES($1::uuid,'SCHOOL_SMART_CLASSROOM_VIEW')`,
			[]any{directorMembershipID}},
		seedStep{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{classID, studentID}},
		seedStep{`INSERT INTO parent_student_relationships(parent_user_id,student_user_id,school_id,status) VALUES($1::uuid,$2::uuid,$3::uuid,'active')`,
			[]any{parentID, studentID, schoolID}},
		seedStep{`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES
			($1::uuid,$2::uuid,'class',$3::uuid,'active'),($1::uuid,$4::uuid,'class',$5::uuid,'active')`,
			[]any{schoolID, supervisorID, classID, otherSupervisorID, otherClassID}},
	)
	for i, questionID := range questionIDs {
		skillID := skillAID
		if i >= 3 {
			skillID = skillBID
		}
		seed = append(seed,
			seedStep{`INSERT INTO questions(id,question_code,current_version,workflow_status,subject_id) VALUES($1::uuid,$2,1,'approved',$3::uuid)`,
				[]any{questionID, fmt.Sprintf("MSRQ-%s-%d", questionID[:8], i), subjectID}},
			seedStep{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1::uuid,1,'mcq',$2,1,'شرح سري')`,
				[]any{questionID, fmt.Sprintf("سؤال سجل %d", i+1)}},
			seedStep{`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'أ'),($1::uuid,1,1,'ب')`, []any{questionID}},
			seedStep{`INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES($1::uuid,$2::uuid,'main')`, []any{questionID, skillID}},
		)
	}
	pinHash := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	// Two ended sessions inside December 2026 (Riyadh), one in November.
	starts := []time.Time{
		time.Date(2026, 12, 3, 7, 0, 0, 0, time.UTC),
		time.Date(2026, 12, 10, 7, 0, 0, 0, time.UTC),
		time.Date(2026, 11, 20, 7, 0, 0, 0, time.UTC),
	}
	for i, sessionID := range sessionIDs {
		seed = append(seed,
			seedStep{`INSERT INTO classroom_sessions(id,school_id,class_id,subject_id,teacher_id,status,published_mode,pin_hash,pin_expires_at,started_at,ended_at)
				VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'ended','batch',$6,$7,$8,$9)`,
				[]any{sessionID, schoolID, classID, subjectID, teacherID, pinHash, starts[i].Add(time.Hour), starts[i], starts[i].Add(45 * time.Minute)}},
			seedStep{`INSERT INTO classroom_batches(id,session_id,batch_number,started_at,ended_at) VALUES($1::uuid,$2::uuid,1,$3,$4)`,
				[]any{batchIDs[i], sessionID, starts[i], starts[i].Add(45 * time.Minute)}},
			seedStep{`INSERT INTO classroom_participants(session_id,student_id,joined_at,attendance_status) VALUES($1::uuid,$2::uuid,$3,'present'),($1::uuid,$4::uuid,$3,'present')`,
				[]any{sessionID, studentID, starts[i], otherStudentID}},
		)
	}
	// Session 1: questions 0,1,2 (skill A), student answers 2 correct of 3.
	// Session 2: questions 3,4 (skill B), student answers 1 correct of 2.
	// November session reuses question 0 and must not count.
	links := []struct{ session, ordinal, question int }{{0, 0, 0}, {0, 1, 1}, {0, 2, 2}, {1, 0, 3}, {1, 1, 4}, {2, 0, 0}}
	for _, link := range links {
		seed = append(seed, seedStep{
			`INSERT INTO classroom_questions(session_id,ordinal,batch_id,question_id,question_version,published_at) VALUES($1::uuid,$2,$3::uuid,$4::uuid,1,$5)`,
			[]any{sessionIDs[link.session], link.ordinal, batchIDs[link.session], questionIDs[link.question], starts[link.session]}})
	}
	answers := []struct {
		session, ordinal int
		student          string
		correct          bool
	}{
		{0, 0, studentID, true}, {0, 1, studentID, true}, {0, 2, studentID, false},
		{1, 0, studentID, true}, {1, 1, studentID, false},
		{2, 0, studentID, true},
		{0, 0, otherStudentID, true},
	}
	for _, answer := range answers {
		seed = append(seed, seedStep{
			`INSERT INTO classroom_responses(session_id,question_ordinal,student_id,selected_option_index,is_correct,submitted_at,updated_at)
			 VALUES($1::uuid,$2,$3::uuid,1,$4,$5,$5)`,
			[]any{sessionIDs[answer.session], answer.ordinal, answer.student, answer.correct, starts[answer.session].Add(10 * time.Minute)}})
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
	from := time.Date(2026, 11, 30, 21, 0, 0, 0, time.UTC) // 2026-12-01 Riyadh
	to := time.Date(2026, 12, 31, 21, 0, 0, 0, time.UTC)
	for _, actor := range []struct {
		id    string
		roles []string
	}{
		{studentID, []string{"student"}},
		{parentID, []string{"parent"}},
		{supervisorID, []string{"supervisor"}},
		{directorID, []string{"school_admin"}},
	} {
		record, err := repo.MonthlySessionRecord(ctx, actor.id, actor.roles, studentID, from, to)
		if err != nil {
			t.Fatalf("actor %v: %v", actor.roles, err)
		}
		if record.SessionsAttended != 2 || record.QuestionsAnswered != 5 || record.CorrectAnswers != 3 {
			t.Fatalf("actor %v totals = %+v, want 2 sessions, 5 answered, 3 correct", actor.roles, record)
		}
		if record.Accuracy == nil || *record.Accuracy != 60 {
			t.Fatalf("actor %v accuracy = %v, want 60", actor.roles, record.Accuracy)
		}
		if len(record.Sessions) != 2 || len(record.Skills) != 2 || len(record.DailyTrend) != 2 {
			t.Fatalf("actor %v rows sessions=%d skills=%d trend=%d", actor.roles, len(record.Sessions), len(record.Skills), len(record.DailyTrend))
		}
	}
	record, err := repo.MonthlySessionRecord(ctx, parentID, []string{"parent"}, studentID, from, to)
	if err != nil {
		t.Fatal(err)
	}
	bySkill := map[string]realtime.MonthlySessionSkill{}
	for _, skill := range record.Skills {
		bySkill[skill.SkillName] = skill
	}
	if bySkill["العمليات"].Answered != 3 || bySkill["العمليات"].Correct != 2 ||
		bySkill["الكسور"].Answered != 2 || bySkill["الكسور"].Correct != 1 {
		t.Fatalf("skills = %+v", record.Skills)
	}
	for _, actor := range []struct {
		id    string
		roles []string
	}{
		{otherStudentID, []string{"student"}},
		{otherSupervisorID, []string{"supervisor"}},
		{teacherID, []string{"teacher"}},
	} {
		if _, err := repo.MonthlySessionRecord(ctx, actor.id, actor.roles, studentID, from, to); err != realtime.ErrNotFound {
			t.Fatalf("actor %v err = %v, want ErrNotFound", actor.roles, err)
		}
	}
	// Empty month for an authorized parent is an empty record, not an error.
	empty, err := repo.MonthlySessionRecord(ctx, parentID, []string{"parent"}, studentID,
		time.Date(2027, 1, 31, 21, 0, 0, 0, time.UTC), time.Date(2027, 2, 28, 21, 0, 0, 0, time.UTC))
	if err != nil || empty.SessionsAttended != 0 || empty.Accuracy != nil {
		t.Fatalf("empty month = %+v err=%v", empty, err)
	}
}
