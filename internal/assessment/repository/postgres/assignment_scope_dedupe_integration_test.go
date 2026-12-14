package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// Directed-assessment scope and duplicate regression (audit F1/F4, 2026-12-13).
func TestAssignmentScopeAndDedupePostgres(t *testing.T) {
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
		"schools", "classes", "class_memberships", "user_roles",
		"school_memberships", "school_membership_permissions",
		"school_contracts", "school_contract_modules", "school_supervisor_scopes",
		"teaching_assignments", "assessments", "assessment_versions", "paths",
		"assessment_assignments", "assessment_assignment_users",
		"assessment_assignment_classes", "assessment_attempts", "audit_logs",
		"subjects", "users", "content_trainer_path_scopes", "content_trainer_subject_scopes",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatal(err)
		}
	}
	const (
		schoolA      = "30000000-0000-4000-8000-000000000001"
		schoolB      = "30000000-0000-4000-8000-000000000002"
		classA       = "30000000-0000-4000-8000-000000000011"
		classB       = "30000000-0000-4000-8000-000000000012"
		classC       = "30000000-0000-4000-8000-000000000013"
		supClass     = "30000000-0000-4000-8000-000000000021"
		supWhole     = "30000000-0000-4000-8000-000000000022"
		director     = "30000000-0000-4000-8000-000000000023"
		teacherOwner = "30000000-0000-4000-8000-000000000024"
		teacherOther = "30000000-0000-4000-8000-000000000025"
		studentA     = "30000000-0000-4000-8000-000000000031"
		studentB     = "30000000-0000-4000-8000-000000000032"
		schoolExam   = "30000000-0000-4000-8000-000000000041"
		teacherExam  = "30000000-0000-4000-8000-000000000042"
		membership   = "30000000-0000-4000-8000-000000000051"
		contract     = "30000000-0000-4000-8000-000000000052"
	)
	stmts := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,'DA','A','active'),($2::uuid,'DB','B','active')`, []any{schoolA, schoolB}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$4::uuid,'CA','A','active'),($2::uuid,$4::uuid,'CB','B','active'),($3::uuid,$5::uuid,'CC','C','active')`, []any{classA, classB, classC, schoolA, schoolB}},
		{`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1::uuid,$2::uuid,'class',$3::uuid,'active'),($1::uuid,$4::uuid,'school',NULL,'active')`, []any{schoolA, supClass, classA, supWhole}},
		{`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,$3::uuid,'school_admin','active')`, []any{membership, schoolA, director}},
		{`INSERT INTO school_membership_permissions(membership_id,permission) VALUES($1::uuid,'SCHOOL_ASSESSMENTS_MANAGE')`, []any{membership}},
		{`INSERT INTO school_contracts(id,school_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{contract, schoolA}},
		{`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1::uuid,'SCHOOL_ASSESSMENTS',true)`, []any{contract}},
		{`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,status) VALUES($1::uuid,$2::uuid,$3::uuid,'active'),($1::uuid,$4::uuid,$5::uuid,'active')`, []any{schoolA, teacherOwner, classA, teacherOther, classB}},
		{`INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'student'),($2::uuid,'student')`, []any{studentA, studentB}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$3::uuid,'active'),($2::uuid,$4::uuid,'active')`, []any{classA, classB, studentA, studentB}},
		{`INSERT INTO assessments(id,assessment_code,owner_type,owner_user_id,owner_school_id,created_by,workflow_status,current_version,published_version,is_published,is_visible) VALUES($1::uuid,'DIR-SCH','school',NULL,$3::uuid,$4::uuid,'approved',1,1,true,true),($2::uuid,'DIR-TCH','teacher',$5::uuid,NULL,$5::uuid,'approved',1,1,true,true)`, []any{schoolExam, teacherExam, schoolA, director, teacherOwner}},
		{`INSERT INTO paths(id,code,name,status) VALUES('30000000-0000-4000-8000-000000000061'::uuid,'DP','P','active')`, []any{}},
		{`INSERT INTO assessment_versions(assessment_id,version,title,max_attempts,path_id,assessment_kind,access_type) VALUES($1::uuid,1,'School exam',2,'30000000-0000-4000-8000-000000000061'::uuid,'normal','private'),($2::uuid,1,'Teacher exam',2,'30000000-0000-4000-8000-000000000061'::uuid,'normal','private')`, []any{schoolExam, teacherExam}},
	}
	for _, s := range stmts {
		if _, err := db.Exec(ctx, s.sql, s.args...); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(ctx, `INSERT INTO subjects(id,path_id,code,name,status) VALUES('30000000-0000-4000-8000-000000000062'::uuid,'30000000-0000-4000-8000-000000000061'::uuid,'DS','S','active'),('30000000-0000-4000-8000-000000000063'::uuid,'30000000-0000-4000-8000-000000000061'::uuid,'DT','T','active')`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO users(id,email,password_hash,name,status) VALUES($1::uuid,'t@example.invalid','x','Teacher','active')`, teacherOwner); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'teacher')`, teacherOwner); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'teacher','active')`, schoolA, teacherOwner); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE teaching_assignments SET subject_id='30000000-0000-4000-8000-000000000062'::uuid WHERE teacher_id=$1::uuid`, teacherOwner); err != nil {
		t.Fatal(err)
	}
	repo := New(db, operationspg.NewAuditWriter())
	if ok, err := repo.CanAuthor(ctx, teacherOwner, "30000000-0000-4000-8000-000000000061", "30000000-0000-4000-8000-000000000062"); err != nil || !ok {
		t.Fatalf("teacher assigned subject cannot author: ok=%v err=%v", ok, err)
	}
	if ok, err := repo.CanAuthor(ctx, teacherOwner, "30000000-0000-4000-8000-000000000061", "30000000-0000-4000-8000-000000000063"); err != nil || ok {
		t.Fatalf("teacher unassigned subject can author: ok=%v err=%v", ok, err)
	}
	sup := []identity.Role{identity.RoleSupervisor}
	teacher := []identity.Role{identity.RoleTeacher}

	if _, err := repo.CreateAssignment(ctx, supClass, sup, schoolExam, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classB}}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("class supervisor targeted class outside scope: err=%v", err)
	}
	if _, err := repo.CreateAssignment(ctx, supClass, sup, schoolExam, assessment.AssignmentWrite{SchoolID: schoolA, UserIDs: []string{studentB}}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("class supervisor targeted student outside scope: err=%v", err)
	}
	first, err := repo.CreateAssignment(ctx, supClass, sup, schoolExam, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classA}})
	if err != nil {
		t.Fatalf("class supervisor in-scope assignment: %v", err)
	}
	dup, err := repo.CreateAssignment(ctx, supClass, sup, schoolExam, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classA}})
	if err != nil || dup.ID != first.ID {
		t.Fatalf("duplicate assignment not idempotent: first=%s dup=%s err=%v", first.ID, dup.ID, err)
	}
	whole, err := repo.CreateAssignment(ctx, supWhole, sup, schoolExam, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classB}})
	if err != nil {
		t.Fatalf("whole-school supervisor assignment: %v", err)
	}
	if _, err := repo.SetAssignmentStatus(ctx, supClass, sup, whole.ID, assessment.AssignmentClosed); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("class supervisor closed out-of-scope assignment: err=%v", err)
	}
	page, err := repo.ListAssignments(ctx, teacherOther, teacher, schoolExam, 1, 20)
	if err != nil || len(page.Items) != 0 {
		t.Fatalf("unrelated teacher listed school assignments: %+v err=%v", page.Items, err)
	}
	if _, err := repo.CreateAssignment(ctx, teacherOwner, teacher, teacherExam, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classB}}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("teacher targeted class outside teaching assignment: err=%v", err)
	}
	own, err := repo.CreateAssignment(ctx, teacherOwner, teacher, teacherExam, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classA}})
	if err != nil {
		t.Fatalf("teacher in-scope assignment: %v", err)
	}
	ownDup, err := repo.CreateAssignment(ctx, teacherOwner, teacher, teacherExam, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classA}})
	if err != nil || ownDup.ID != own.ID {
		t.Fatalf("teacher duplicate assignment not idempotent: %s %s err=%v", own.ID, ownDup.ID, err)
	}
	// Overlapping user + class audiences must yield one learner card.
	if _, err := repo.CreateAssignment(ctx, director, []identity.Role{identity.RoleSchoolAdmin}, schoolExam, assessment.AssignmentWrite{SchoolID: schoolA, UserIDs: []string{studentA}}); err != nil {
		t.Fatalf("director user assignment: %v", err)
	}
	cards, _, err := repo.ListLearnerAssignments(ctx, studentA, 1, 20)
	if err != nil {
		t.Fatal(err)
	}
	count := 0
	for _, c := range cards {
		if c.AssessmentID == schoolExam {
			count++
		}
	}
	if count != 1 {
		t.Fatalf("learner cards for one assessment=%d want 1: %+v", count, cards)
	}
}
