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

func TestSchoolAssessmentRBACAndAssignmentPostgres(t *testing.T) {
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
		"schools",
		"school_memberships",
		"school_supervisor_scopes",
		"teaching_assignments",
		"assessments",
		"classes",
		"class_memberships",
		"user_roles",
		"assessment_assignments",
		"assessment_assignment_users",
		"assessment_assignment_classes",
		"audit_logs",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatal(err)
		}
	}

	const schoolA = "20000000-0000-4000-8000-000000000001"
	const schoolB = "20000000-0000-4000-8000-000000000002"
	const archivedSchool = "20000000-0000-4000-8000-000000000003"
	const supervisorUser = "20000000-0000-4000-8000-000000000011"
	const directorUser = "20000000-0000-4000-8000-000000000012"
	const teacherUser = "20000000-0000-4000-8000-000000000013"
	const foreignSupervisor = "20000000-0000-4000-8000-000000000014"
	const classA = "20000000-0000-4000-8000-000000000021"
	const schoolAssessment = "20000000-0000-4000-8000-000000000031"

	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{
			`INSERT INTO schools(id, code, name, status) VALUES
			  ($1::uuid, 'SCH-A', 'مدرسة أ', 'active'),
			  ($2::uuid, 'SCH-B', 'مدرسة ب', 'active'),
			  ($3::uuid, 'SCH-ARC', 'مدرسة مؤرشفة', 'archived')`,
			[]any{schoolA, schoolB, archivedSchool},
		},
		{
			`INSERT INTO classes(id, school_id, code, name, status) VALUES
			  ($1::uuid, $2::uuid, 'C-A', 'الفصل أ', 'active')`,
			[]any{classA, schoolA},
		},
		{
			`INSERT INTO school_memberships(school_id, user_id, role, status) VALUES
			  ($1::uuid, $2::uuid, 'school_admin', 'active')`,
			[]any{schoolA, directorUser},
		},
		{
			`INSERT INTO school_supervisor_scopes(school_id, supervisor_user_id, scope_type, status) VALUES
			  ($1::uuid, $2::uuid, 'school', 'active'),
			  ($3::uuid, $2::uuid, 'school', 'active'),
			  ($4::uuid, $5::uuid, 'school', 'active')`,
			[]any{schoolA, supervisorUser, archivedSchool, schoolB, foreignSupervisor},
		},
		{
			`INSERT INTO teaching_assignments(school_id, teacher_id, class_id, status) VALUES
			  ($1::uuid, $2::uuid, $3::uuid, 'active')`,
			[]any{schoolA, teacherUser, classA},
		},
		{
			`INSERT INTO assessments(id, assessment_code, owner_type, owner_school_id, created_by, workflow_status, current_version, published_version, is_published, is_visible) VALUES
			  ($1::uuid, 'SCH-ASM-1', 'school', $2::uuid, $3::uuid, 'approved', 1, 1, true, true)`,
			[]any{schoolAssessment, schoolA, directorUser},
		},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}

	repo := New(db, operationspg.NewAuditWriter())

	// 1. CanManageSchool must accept school_supervisor_scopes and active school_memberships, and reject cross-school / archived.
	for _, tc := range []struct {
		name     string
		userID   string
		schoolID string
		want     bool
	}{
		{"supervisor scope active school", supervisorUser, schoolA, true},
		{"director membership active school", directorUser, schoolA, true},
		{"supervisor archived school denied", supervisorUser, archivedSchool, false},
		{"supervisor cross-school denied", supervisorUser, schoolB, false},
		{"teacher denied", teacherUser, schoolA, false},
	} {
		got, err := repo.CanManageSchool(ctx, tc.userID, tc.schoolID)
		if err != nil {
			t.Fatalf("%s: unexpected error: %v", tc.name, err)
		}
		if got != tc.want {
			t.Fatalf("%s: got %v want %v", tc.name, got, tc.want)
		}
	}

	// 2. Teacher without school_admin/supervisor cannot assign school-owned assessment.
	_, err = repo.CreateAssignment(ctx, teacherUser, []identity.Role{identity.RoleTeacher}, schoolAssessment, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classA},
	})
	if !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("teacher assigned school-owned assessment: got err=%v want ErrConflict", err)
	}

	// 3. Cross-school supervisor cannot assign schoolA assessment.
	_, err = repo.CreateAssignment(ctx, foreignSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classA},
	})
	if !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("foreign supervisor assigned schoolA assessment: got err=%v want ErrConflict", err)
	}

	// 4. Scoped supervisor can assign school-owned assessment to classA and toggle its status.
	supCreated, err := repo.CreateAssignment(ctx, supervisorUser, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classA},
	})
	if err != nil || supCreated.ID == "" || len(supCreated.ClassIDs) != 1 || supCreated.ClassIDs[0] != classA {
		t.Fatalf("scoped supervisor failed to assign school assessment: %+v err=%v", supCreated, err)
	}
	updated, err := repo.SetAssignmentStatus(ctx, supervisorUser, []identity.Role{identity.RoleSupervisor}, supCreated.ID, assessment.AssignmentClosed)
	if err != nil || updated.Status != assessment.AssignmentClosed {
		t.Fatalf("scoped supervisor failed to close school assignment: %+v err=%v", updated, err)
	}

	// 5. School director can also assign school-owned assessment.
	dirCreated, err := repo.CreateAssignment(ctx, directorUser, []identity.Role{identity.RoleSchoolAdmin}, schoolAssessment, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classA},
	})
	if err != nil || dirCreated.ID == "" {
		t.Fatalf("school director failed to assign school assessment: %+v err=%v", dirCreated, err)
	}
}
