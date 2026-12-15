package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// Directed-assessment result reflection (audit F5, 2026-12-13): the directing
// teacher/supervisor/director sees participants/target and the average of each
// targeted student's latest submitted attempt, scoped to the actor's classes.
func TestAssignmentResultSummaryPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies public migrations")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, table := range []string{
		"schools", "classes", "class_memberships", "users", "user_roles",
		"school_memberships", "school_membership_permissions",
		"school_contracts", "school_contract_modules", "school_supervisor_scopes",
		"teaching_assignments", "assessments", "assessment_versions", "paths",
		"subjects", "assessment_assignments", "assessment_assignment_users",
		"assessment_assignment_classes", "assessment_attempts", "assessment_results",
		"audit_logs",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatal(err)
		}
	}
	const (
		schoolA    = "31000000-0000-4000-8000-000000000001"
		schoolB    = "31000000-0000-4000-8000-000000000002"
		classA     = "31000000-0000-4000-8000-000000000011"
		classB     = "31000000-0000-4000-8000-000000000012"
		classC     = "31000000-0000-4000-8000-000000000013"
		supClassA  = "31000000-0000-4000-8000-000000000021"
		supClassB  = "31000000-0000-4000-8000-000000000022"
		supWhole   = "31000000-0000-4000-8000-000000000023"
		supOther   = "31000000-0000-4000-8000-000000000024"
		directorA  = "31000000-0000-4000-8000-000000000025"
		directorB  = "31000000-0000-4000-8000-000000000026"
		teacherA   = "31000000-0000-4000-8000-000000000027"
		teacherB   = "31000000-0000-4000-8000-000000000028"
		teacherOff = "31000000-0000-4000-8000-000000000029"
		student1   = "31000000-0000-4000-8000-000000000031"
		student2   = "31000000-0000-4000-8000-000000000032"
		student3   = "31000000-0000-4000-8000-000000000033"
		exam       = "31000000-0000-4000-8000-000000000041"
		assignAB   = "31000000-0000-4000-8000-000000000051"
		assignA    = "31000000-0000-4000-8000-000000000052"
		pathID     = "31000000-0000-4000-8000-000000000061"
		subjectS   = "31000000-0000-4000-8000-000000000062"
		subjectT   = "31000000-0000-4000-8000-000000000063"
		memberA    = "31000000-0000-4000-8000-000000000071"
		memberB    = "31000000-0000-4000-8000-000000000072"
		contractA  = "31000000-0000-4000-8000-000000000073"
		contractB  = "31000000-0000-4000-8000-000000000074"
	)
	stmts := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,'RA','A','active'),($2::uuid,'RB','B','active')`, []any{schoolA, schoolB}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$4::uuid,'CA','A','active'),($2::uuid,$4::uuid,'CB','B','active'),($3::uuid,$5::uuid,'CC','C','active')`, []any{classA, classB, classC, schoolA, schoolB}},
		{`INSERT INTO users(id,email,password_hash,name,status) SELECT ('31000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'u'||n||'@example.invalid','x','U'||n,'active' FROM generate_series(21,33) n`, nil},
		{`INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'student'),($2::uuid,'student'),($3::uuid,'student')`, []any{student1, student2, student3}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$3::uuid,'active'),($1::uuid,$4::uuid,'active'),($2::uuid,$5::uuid,'active')`, []any{classA, classB, student1, student2, student3}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active'),($1::uuid,$3::uuid,'student','active'),($1::uuid,$4::uuid,'student','active')`, []any{schoolA, student1, student2, student3}},
		{`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1::uuid,$2::uuid,'class',$3::uuid,'active'),($1::uuid,$4::uuid,'class',$5::uuid,'active'),($1::uuid,$6::uuid,'school',NULL,'active'),($7::uuid,$8::uuid,'class',$9::uuid,'active')`, []any{schoolA, supClassA, classA, supClassB, classB, supWhole, schoolB, supOther, classC}},
		{`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1::uuid,$3::uuid,$5::uuid,'school_admin','active'),($2::uuid,$4::uuid,$6::uuid,'school_admin','active')`, []any{memberA, memberB, schoolA, schoolB, directorA, directorB}},
		{`INSERT INTO school_membership_permissions(membership_id,permission) VALUES($1::uuid,'SCHOOL_ASSESSMENTS_MANAGE'),($2::uuid,'SCHOOL_ASSESSMENTS_MANAGE')`, []any{memberA, memberB}},
		{`INSERT INTO school_contracts(id,school_id,status) VALUES($1::uuid,$3::uuid,'active'),($2::uuid,$4::uuid,'active')`, []any{contractA, contractB, schoolA, schoolB}},
		{`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1::uuid,'SCHOOL_ASSESSMENTS',true),($2::uuid,'SCHOOL_ASSESSMENTS',true)`, []any{contractA, contractB}},
		{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,'RP','P','active')`, []any{pathID}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$3::uuid,'RS','S','active'),($2::uuid,$3::uuid,'RT','T','active')`, []any{subjectS, subjectT, pathID}},
		{`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status) VALUES($1::uuid,$2::uuid,$3::uuid,$6::uuid,'active'),($1::uuid,$4::uuid,$5::uuid,$6::uuid,'active'),($1::uuid,$7::uuid,$3::uuid,$8::uuid,'active')`, []any{schoolA, teacherA, classA, teacherB, classB, subjectS, teacherOff, subjectT}},
		{`INSERT INTO assessments(id,assessment_code,owner_type,owner_school_id,created_by,workflow_status,current_version,published_version,is_published,is_visible) VALUES($1::uuid,'RES-SCH','school',$2::uuid,$3::uuid,'approved',1,1,true,true)`, []any{exam, schoolA, directorA}},
		{`INSERT INTO assessment_versions(assessment_id,version,title,max_attempts,path_id,subject_id,assessment_kind,access_type) VALUES($1::uuid,1,'Directed exam',3,$2::uuid,$3::uuid,'normal','private')`, []any{exam, pathID, subjectS}},
		{`INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,status,created_by) VALUES($1::uuid,$3::uuid,1,$4::uuid,'active',$5::uuid),($2::uuid,$3::uuid,1,$4::uuid,'active',$5::uuid)`, []any{assignAB, assignA, exam, schoolA, directorA}},
		{`INSERT INTO assessment_assignment_classes(assignment_id,class_id) VALUES($1::uuid,$3::uuid),($1::uuid,$4::uuid),($2::uuid,$3::uuid)`, []any{assignAB, assignA, classA, classB}},
	}
	for _, s := range stmts {
		if _, err := db.Exec(ctx, s.sql, s.args...); err != nil {
			t.Fatal(err)
		}
	}
	// student1 submitted twice on assignAB (100 then latest 0), student2 50,
	// student3 80; nobody submitted on assignA yet.
	attempts := []struct {
		id, student string
		number      int
		score       float64
		finalized   string
	}{
		{"31000000-0000-4000-8000-000000000081", student1, 1, 100, "2026-12-13T10:00:00Z"},
		{"31000000-0000-4000-8000-000000000082", student1, 2, 0, "2026-12-13T11:00:00Z"},
		{"31000000-0000-4000-8000-000000000083", student2, 1, 50, "2026-12-13T10:30:00Z"},
		{"31000000-0000-4000-8000-000000000084", student3, 1, 80, "2026-12-13T10:45:00Z"},
	}
	for _, a := range attempts {
		if _, err := db.Exec(ctx, `INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,attempt_number,status,submitted_at) VALUES($1::uuid,$2::uuid,1,$3::uuid,$4::uuid,$5,'submitted',$6::timestamptz)`, a.id, exam, a.student, assignAB, a.number, a.finalized); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(ctx, `INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed,finalized_at) VALUES($1::uuid,$2::uuid,1,$3::uuid,$4,2,$5,$6,0,$7,$8::timestamptz)`, a.id, exam, a.student, a.score, int(a.score)/50, 2-int(a.score)/50, a.score >= 60, a.finalized); err != nil {
			t.Fatal(err)
		}
	}
	repo := New(db, operationspg.NewAuditWriter())
	sup := []identity.Role{identity.RoleSupervisor}
	teacher := []identity.Role{identity.RoleTeacher}
	director := []identity.Role{identity.RoleSchoolAdmin}

	check := func(actor string, roles []identity.Role, assignment string, target, submitted int, average float64) {
		t.Helper()
		got, err := repo.AssignmentResultSummary(ctx, actor, roles, assignment)
		if err != nil {
			t.Fatalf("actor %s assignment %s: %v", actor, assignment, err)
		}
		if got.TargetCount != target || got.SubmittedCount != submitted {
			t.Fatalf("actor %s: target/submitted=%d/%d want %d/%d (%+v)", actor, got.TargetCount, got.SubmittedCount, target, submitted, got)
		}
		if submitted == 0 {
			if got.AverageScore != nil {
				t.Fatalf("actor %s: average=%v want nil with no submissions", actor, *got.AverageScore)
			}
			return
		}
		if got.AverageScore == nil || math.Abs(*got.AverageScore-average) > 0.01 {
			t.Fatalf("actor %s: average=%v want %.2f", actor, got.AverageScore, average)
		}
	}
	deny := func(actor string, roles []identity.Role, assignment string) {
		t.Helper()
		if _, err := repo.AssignmentResultSummary(ctx, actor, roles, assignment); !errors.Is(err, assessment.ErrNotFound) {
			t.Fatalf("actor %s assignment %s: err=%v want ErrNotFound", actor, assignment, err)
		}
	}

	check(directorA, director, assignAB, 3, 3, 43.33)
	check(supWhole, sup, assignAB, 3, 3, 43.33)
	check(supClassA, sup, assignAB, 2, 2, 25)
	check(teacherA, teacher, assignAB, 2, 2, 25)
	check(supClassB, sup, assignAB, 1, 1, 80)
	check(teacherB, teacher, assignAB, 1, 1, 80)
	check(teacherA, teacher, assignA, 2, 0, 0)
	deny(teacherOff, teacher, assignAB) // teaches class A, wrong subject
	deny(supOther, sup, assignAB)       // other school
	deny(directorB, director, assignAB) // other school
	deny(teacherB, teacher, assignA)    // class B teacher, class A assignment
	deny(supClassB, sup, assignA)       // class B supervisor, class A assignment
	deny(student1, []identity.Role{identity.RoleStudent}, assignAB)

	// Assessment-level aggregate unions both assignments without double
	// counting students: same numbers as assignAB for these actors.
	for actor, roles := range map[string][]identity.Role{directorA: director, supWhole: sup} {
		got, err := repo.AssessmentResultSummary(ctx, actor, roles, exam)
		if err != nil || got.TargetCount != 3 || got.SubmittedCount != 3 ||
			got.AverageScore == nil || math.Abs(*got.AverageScore-43.33) > 0.01 ||
			got.AssignmentID != "" || got.SchoolID != schoolA {
			t.Fatalf("assessment summary actor %s: %+v err=%v", actor, got, err)
		}
	}
	got, err := repo.AssessmentResultSummary(ctx, teacherA, teacher, exam)
	if err != nil || got.TargetCount != 2 || got.SubmittedCount != 2 ||
		got.AverageScore == nil || math.Abs(*got.AverageScore-25) > 0.01 {
		t.Fatalf("assessment summary teacher: %+v err=%v", got, err)
	}
	if _, err := repo.AssessmentResultSummary(ctx, teacherOff, teacher, exam); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("assessment summary wrong-subject teacher: err=%v want ErrNotFound", err)
	}
	if _, err := repo.AssessmentResultSummary(ctx, directorB, director, exam); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("assessment summary other-school director: err=%v want ErrNotFound", err)
	}
	batch, err := repo.AssessmentResultSummaries(ctx, teacherA, teacher,
		[]string{exam, "31000000-0000-4000-8000-000000000099"})
	if err != nil || len(batch) != 1 || batch[0].AssessmentID != exam || batch[0].TargetCount != 2 {
		t.Fatalf("batch summaries teacher: %+v err=%v", batch, err)
	}
	batch, err = repo.AssessmentResultSummaries(ctx, teacherOff, teacher, []string{exam})
	if err != nil || len(batch) != 0 {
		t.Fatalf("batch summaries wrong-subject teacher: %+v err=%v", batch, err)
	}

	// Per-student reflection: one deduplicated row per visible targeted
	// student with latest submitted score and submission status; no answers.
	rows, err := repo.AssessmentResultStudents(ctx, directorA, director, exam, 1, 50)
	if err != nil || rows.Total != 3 || len(rows.Items) != 3 {
		t.Fatalf("director student rows: %+v err=%v", rows, err)
	}
	byStudent := map[string]assessment.AssignmentResultStudent{}
	for _, row := range rows.Items {
		if _, dup := byStudent[row.StudentID]; dup {
			t.Fatalf("duplicate student row: %+v", rows.Items)
		}
		byStudent[row.StudentID] = row
	}
	if r := byStudent[student1]; r.Status != "submitted" || r.Score == nil || *r.Score != 0 || r.AttemptCount != 2 {
		t.Fatalf("student1 latest row: %+v", r)
	}
	if r := byStudent[student3]; r.Status != "submitted" || r.Score == nil || *r.Score != 80 {
		t.Fatalf("student3 row: %+v", r)
	}
	rows, err = repo.AssessmentResultStudents(ctx, teacherA, teacher, exam, 1, 50)
	if err != nil || rows.Total != 2 || len(rows.Items) != 2 {
		t.Fatalf("teacher student rows: %+v err=%v", rows, err)
	}
	for _, row := range rows.Items {
		if row.StudentID == student3 {
			t.Fatalf("teacher saw out-of-scope student: %+v", rows.Items)
		}
	}
	if _, err := repo.AssessmentResultStudents(ctx, teacherOff, teacher, exam, 1, 50); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("wrong-subject teacher rows: err=%v want ErrNotFound", err)
	}
	if _, err := repo.AssessmentResultStudents(ctx, directorB, director, exam, 1, 50); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("other-school director rows: err=%v want ErrNotFound", err)
	}
}
