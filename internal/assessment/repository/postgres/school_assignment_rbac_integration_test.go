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
		"users",
		"school_memberships",
		"school_membership_permissions",
		"school_contracts",
		"school_contract_modules",
		"school_supervisor_scopes",
		"teaching_assignments",
		"assessments",
		"assessment_versions",
		"assessment_sections",
		"assessment_version_questions",
		"paths",
		"subjects",
		"questions",
		"question_versions",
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
	const directorNoPerm = "20000000-0000-4000-8000-000000000015"
	const directorNoContract = "20000000-0000-4000-8000-000000000016"
	const foreignTeacher = "20000000-0000-4000-8000-000000000017"
	const classScopedSupervisor = "20000000-0000-4000-8000-000000000018"
	const classA = "20000000-0000-4000-8000-000000000021"
	const classB = "20000000-0000-4000-8000-000000000022"
	const schoolAssessment = "20000000-0000-4000-8000-000000000031"
	const schoolAssessmentWithTeacher = "20000000-0000-4000-8000-000000000032"
	const dirMembershipA = "20000000-0000-4000-8000-000000000041"
	const dirMembershipNoPerm = "20000000-0000-4000-8000-000000000042"
	const dirMembershipNoContract = "20000000-0000-4000-8000-000000000043"
	const contractA = "20000000-0000-4000-8000-000000000051"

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
			  ($1::uuid, $2::uuid, 'C-A', 'الفصل أ', 'active'),
			  ($3::uuid, $2::uuid, 'C-B', 'الفصل ب', 'active')`,
			[]any{classA, schoolA, classB},
		},
		{
			`INSERT INTO school_memberships(id, school_id, user_id, role, status) VALUES
			  ($1::uuid, $2::uuid, $3::uuid, 'school_admin', 'active'),
			  ($4::uuid, $2::uuid, $5::uuid, 'school_admin', 'active'),
			  ($6::uuid, $7::uuid, $8::uuid, 'school_admin', 'active')`,
			[]any{dirMembershipA, schoolA, directorUser, dirMembershipNoPerm, directorNoPerm, dirMembershipNoContract, schoolB, directorNoContract},
		},
		{
			`INSERT INTO school_membership_permissions(membership_id, permission) VALUES
			  ($1::uuid, 'SCHOOL_ASSESSMENTS_MANAGE'),
			  ($2::uuid, 'SCHOOL_ASSESSMENTS_MANAGE')`,
			[]any{dirMembershipA, dirMembershipNoContract},
		},
		{
			`INSERT INTO school_contracts(id, school_id, status) VALUES
			  ($1::uuid, $2::uuid, 'active')`,
			[]any{contractA, schoolA},
		},
		{
			`INSERT INTO school_contract_modules(contract_id, module_code, enabled) VALUES
			  ($1::uuid, 'SCHOOL_ASSESSMENTS', true)`,
			[]any{contractA},
		},
		{
			`INSERT INTO school_supervisor_scopes(school_id, supervisor_user_id, scope_type, class_id, status) VALUES
			  ($1::uuid, $2::uuid, 'school', NULL, 'active'),
			  ($3::uuid, $2::uuid, 'school', NULL, 'active'),
			  ($4::uuid, $5::uuid, 'school', NULL, 'active'),
			  ($6::uuid, $7::uuid, 'class', $8::uuid, 'active')`,
			[]any{schoolA, supervisorUser, archivedSchool, schoolB, foreignSupervisor, schoolA, classScopedSupervisor, classA},
		},
		{
			`INSERT INTO teaching_assignments(school_id, teacher_id, class_id, status) VALUES
			  ($1::uuid, $2::uuid, $3::uuid, 'active')`,
			[]any{schoolA, teacherUser, classA},
		},
		{
			`INSERT INTO assessments(id, assessment_code, owner_type, owner_school_id, created_by, assigned_teacher_id, workflow_status, current_version, published_version, is_published, is_visible) VALUES
			  ($1::uuid, 'SCH-ASM-1', 'school', $2::uuid, $3::uuid, NULL, 'approved', 1, 1, true, true),
			  ($4::uuid, 'SCH-ASM-LEAK', 'school', $2::uuid, $3::uuid, $5::uuid, 'approved', 1, 1, true, true)`,
			[]any{schoolAssessment, schoolA, directorUser, schoolAssessmentWithTeacher, foreignTeacher},
		},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}

	// A real published assignment must reference a pinned version and licensed
	// path. Temp tables omit foreign keys, so explicitly seed that invariant.
	const assignmentPath = "20000000-0000-4000-8000-000000000091"
	const assignmentSubject = "20000000-0000-4000-8000-000000000092"
	if _, err := db.Exec(ctx, `INSERT INTO paths(id,code,name) VALUES($1,'ASS-P','Path')`, assignmentPath); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'ASS-S','Subject')`, assignmentSubject, assignmentPath); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,access_type,version_status,published_at)
	VALUES($1,1,'School test',$3,$4,'normal','exam','private','published',now()),($2,1,'Assigned teacher test',$3,$4,'normal','exam','private','published',now())`, schoolAssessment, schoolAssessmentWithTeacher, assignmentPath, assignmentSubject); err != nil {
		t.Fatal(err)
	}

	repo := New(db, operationspg.NewAuditWriter())

	// Mirror the production AdminScopeWriter lifecycle: scope is not independent membership.
	if _, err := db.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES
		($1::uuid,$2::uuid,'supervisor','active'),($3::uuid,$2::uuid,'supervisor','active'),($4::uuid,$5::uuid,'supervisor','active'),($1::uuid,$6::uuid,'supervisor','active')`, schoolA, supervisorUser, archivedSchool, schoolB, foreignSupervisor, classScopedSupervisor); err != nil {
		t.Fatal(err)
	}
	// 1. School-assessment management needs membership and applicable delegation; foreign/archived schools denied.
	for _, tc := range []struct {
		name     string
		userID   string
		schoolID string
		want     bool
	}{
		{"supervisor scope active school", supervisorUser, schoolA, true},
		{"director membership active school", directorUser, schoolA, true},
		{"director missing SCHOOL_ASSESSMENTS_MANAGE denied", directorNoPerm, schoolA, false},
		{"director missing SCHOOL_ASSESSMENTS contract denied", directorNoContract, schoolB, false},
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

	// 4b. A class-scoped supervisor may assign only their own classes.
	if _, err := repo.CreateAssignment(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classB},
	}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("class-scoped supervisor assigned classB outside scope: err=%v want ErrConflict", err)
	}
	classScopedCreated, err := repo.CreateAssignment(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classA},
	})
	if err != nil || classScopedCreated.ID == "" {
		t.Fatalf("class-scoped supervisor should assign classA: %+v err=%v", classScopedCreated, err)
	}
	// Individual targets use the same class authority as class-wide assignments.
	const studentA = "20000000-0000-4000-8000-000000000081"
	const studentB = "20000000-0000-4000-8000-000000000082"
	if _, err := db.Exec(ctx, `INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active'),($3::uuid,$4::uuid,'active')`, classA, studentA, classB, studentB); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash) VALUES($1,'scope-student-a@example.invalid','Student A','x'),($2,'scope-student-b@example.invalid','Student B','x')`, studentA, studentB); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$2,'student','active'),($1,$3,'student','active')`, schoolA, studentA, studentB); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'student'),($2::uuid,'student')`, studentA, studentB); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.CreateAssignment(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{SchoolID: schoolA, UserIDs: []string{studentB}}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("class-scoped supervisor assigned foreign student: %v", err)
	}
	if item, err := repo.CreateAssignment(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{SchoolID: schoolA, UserIDs: []string{studentA}}); err != nil || len(item.UserIDs) != 1 || item.UserIDs[0] != studentA {
		t.Fatalf("class-scoped supervisor cannot assign own student: %+v %v", item, err)
	}
	fullClassBCreated, err := repo.CreateAssignment(ctx, supervisorUser, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classB},
	})
	if err != nil || fullClassBCreated.ID == "" {
		t.Fatalf("school-wide supervisor should assign classB: %+v err=%v", fullClassBCreated, err)
	}
	if _, err := repo.SetAssignmentStatus(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, fullClassBCreated.ID, assessment.AssignmentClosed); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("class-scoped supervisor changed out-of-scope classB assignment: err=%v want ErrConflict", err)
	}
	scopedPage, err := repo.ListAssignments(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, 1, 100)
	if err != nil {
		t.Fatalf("class-scoped supervisor list failed: %v", err)
	}
	seenScoped, sawClassB := false, false
	for _, item := range scopedPage.Items {
		if item.ID == classScopedCreated.ID {
			seenScoped = true
		}
		if item.ID == fullClassBCreated.ID {
			sawClassB = true
		}
	}
	if !seenScoped || sawClassB {
		t.Fatalf("class-scoped supervisor list scope wrong: seen=%v sawClassB=%v items=%d", seenScoped, sawClassB, len(scopedPage.Items))
	}
	// A teacher who teaches a class in the school but does not own or get
	// assigned this school assessment must not read its assignment list.
	teacherLeakPage, err := repo.ListAssignments(ctx, teacherUser, []identity.Role{identity.RoleTeacher}, schoolAssessment, 1, 100)
	if err != nil {
		t.Fatalf("teacher list assignment scope check failed: %v", err)
	}
	if len(teacherLeakPage.Items) != 0 {
		t.Fatalf("teacher read %d assignment(s) of an assessment they do not own", len(teacherLeakPage.Items))
	}

	// A whole-school assignment has no class rows; class-scoped supervisors
	// must not read or mutate it.
	var wholeSchoolAssignmentID string
	if err := db.QueryRow(ctx, `INSERT INTO assessment_assignments(assessment_id,assessment_version,school_id,status,created_by,targets_entire_school) VALUES ($1::uuid,1,$2::uuid,'active',$3::uuid,true) RETURNING id::text`, schoolAssessment, schoolA, directorUser).Scan(&wholeSchoolAssignmentID); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.SetAssignmentStatus(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, wholeSchoolAssignmentID, assessment.AssignmentClosed); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("class-scoped supervisor changed whole-school assignment: err=%v want ErrConflict", err)
	}
	wholeScopedPage, err := repo.ListAssignments(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, 1, 100)
	if err != nil {
		t.Fatalf("class-scoped supervisor list after whole-school assignment failed: %v", err)
	}
	for _, item := range wholeScopedPage.Items {
		if item.ID == wholeSchoolAssignmentID {
			t.Fatal("class-scoped supervisor read whole-school assignment outside scope")
		}
	}

	// Revoked membership must block read, write and school management even if the stale delegation remains.
	if _, err := db.Exec(ctx, `UPDATE school_memberships SET status='revoked' WHERE school_id=$1::uuid AND user_id=$2::uuid`, schoolA, classScopedSupervisor); err != nil {
		t.Fatal(err)
	}
	if allowed, err := repo.CanManageSchool(ctx, classScopedSupervisor, schoolA); err != nil || allowed {
		t.Errorf("revoked membership management=%v err=%v", allowed, err)
	}
	if _, err := repo.CreateAssignment(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classA}}); !errors.Is(err, assessment.ErrConflict) {
		t.Errorf("revoked membership created assignment: %v", err)
	}
	if _, err := repo.SetAssignmentStatus(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, classScopedCreated.ID, assessment.AssignmentClosed); !errors.Is(err, assessment.ErrConflict) {
		t.Errorf("revoked membership closed assignment: %v", err)
	}
	var originalStatus string
	if err := db.QueryRow(ctx, `SELECT status FROM assessment_assignments WHERE id=$1::uuid`, classScopedCreated.ID).Scan(&originalStatus); err != nil || originalStatus != "active" {
		t.Errorf("denied assignment mutation changed state=%s err=%v", originalStatus, err)
	}
	if page, err := repo.ListAssignments(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, 1, 100); err != nil || len(page.Items) != 0 {
		t.Errorf("revoked membership list %d err=%v", len(page.Items), err)
	}
	if _, err := db.Exec(ctx, `UPDATE school_memberships SET status='active' WHERE school_id=$1::uuid AND user_id=$2::uuid;`, schoolA, classScopedSupervisor); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE school_supervisor_scopes SET status='revoked' WHERE school_id=$1::uuid AND supervisor_user_id=$2::uuid`, schoolA, classScopedSupervisor); err != nil {
		t.Fatal(err)
	}
	if allowed, err := repo.CanManageSchool(ctx, classScopedSupervisor, schoolA); err != nil || allowed {
		t.Errorf("membership-only management=%v err=%v", allowed, err)
	}
	if _, err := repo.CreateAssignment(ctx, classScopedSupervisor, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classA}}); !errors.Is(err, assessment.ErrConflict) {
		t.Errorf("membership-only assignment=%v", err)
	}
	if _, err := db.Exec(ctx, `UPDATE school_supervisor_scopes SET status='active' WHERE school_id=$1::uuid AND supervisor_user_id=$2::uuid`, schoolA, classScopedSupervisor); err != nil {
		t.Fatal(err)
	}
	if allowed, err := repo.CanManageSchool(ctx, classScopedSupervisor, schoolA); err != nil || !allowed {
		t.Errorf("restored scoped management=%v err=%v", allowed, err)
	}

	// 5. School director can also assign school-owned assessment.
	dirCreated, err := repo.CreateAssignment(ctx, directorUser, []identity.Role{identity.RoleSchoolAdmin}, schoolAssessment, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classA},
	})
	if err != nil || dirCreated.ID == "" {
		t.Fatalf("school director failed to assign school assessment: %+v err=%v", dirCreated, err)
	}

	// 6. Challenge 3: school_admin without SCHOOL_ASSESSMENTS_MANAGE cannot assign school-owned assessment.
	if _, err := repo.CreateAssignment(ctx, directorNoPerm, []identity.Role{identity.RoleSchoolAdmin}, schoolAssessment, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classA},
	}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("director without SCHOOL_ASSESSMENTS_MANAGE assigned schoolA assessment: err=%v want ErrConflict", err)
	}

	// 7. Challenge 1: foreignTeacher cannot list or assign schoolA's assessment even if assigned_teacher_id is populated.
	if _, err := repo.CreateAssignment(ctx, foreignTeacher, []identity.Role{identity.RoleTeacher}, schoolAssessmentWithTeacher, assessment.AssignmentWrite{
		SchoolID: schoolA,
		ClassIDs: []string{classA},
	}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("foreignTeacher assigned schoolA assessment via assigned_teacher_id: err=%v want ErrConflict", err)
	}
	listed, err := repo.List(ctx, assessment.ListQuery{TeacherScopeUserID: foreignTeacher, Limit: 20, Page: 1})
	if err != nil {
		t.Fatalf("teacher List error: %v", err)
	}
	for _, item := range listed.Items {
		if item.ID == schoolAssessmentWithTeacher {
			t.Fatalf("teacher List leaked schoolA assessment %s via assigned_teacher_id", schoolAssessmentWithTeacher)
		}
	}

	if allowed, err := repo.CanManageSchool(ctx, foreignSupervisor, schoolB); err != nil || allowed {
		t.Errorf("supervisor without contract granted assessment management: %v %v", allowed, err)
	}
	// Keep the teacher account and role active; only the school membership
	// changes during the following scope regression.
	if _, err := db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,'scope-teacher@example.invalid','Scope Teacher','x','active')`, foreignTeacher); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'teacher')`, foreignTeacher); err != nil {
		t.Fatal(err)
	}
	// Stale active teaching assignments left by a same-role school move are
	// not independent authority. Existing rows / school history stay untouched.
	if _, err := db.Exec(ctx, `INSERT INTO teaching_assignments(school_id,teacher_id,class_id,status) VALUES($1::uuid,$2::uuid,$3::uuid,'active')`, schoolA, foreignTeacher, classA); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'teacher','revoked')`, schoolA, foreignTeacher); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.CreateAssignment(ctx, foreignTeacher, []identity.Role{identity.RoleTeacher}, schoolAssessmentWithTeacher, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classA}}); !errors.Is(err, assessment.ErrConflict) {
		t.Errorf("stale assignment with revoked teacher membership granted exam delivery: %v", err)
	}
	if _, err := db.Exec(ctx, `UPDATE school_memberships SET status='active' WHERE school_id=$1::uuid AND user_id=$2::uuid AND role='teacher'`, schoolA, foreignTeacher); err != nil {
		t.Fatal(err)
	}
	if got, err := repo.CreateAssignment(ctx, foreignTeacher, []identity.Role{identity.RoleTeacher}, schoolAssessmentWithTeacher, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classA}}); err != nil || got.ID == "" {
		t.Fatalf("active teacher assignment should work within licensed class: %+v %v", got, err)
	}
	if _, err := repo.CreateAssignment(ctx, foreignTeacher, []identity.Role{identity.RoleTeacher}, schoolAssessmentWithTeacher, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classB}}); !errors.Is(err, assessment.ErrConflict) {
		t.Errorf("teacher outside assigned class permitted: %v", err)
	}
	if _, err := db.Exec(ctx, `UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1::uuid`, contractA); err != nil {
		t.Fatal(err)
	}
	if allowed, err := repo.CanManageSchool(ctx, supervisorUser, schoolA); err != nil || allowed {
		t.Errorf("disabled assessments module still allowed supervisor: %v %v", allowed, err)
	}
	if _, err := repo.CreateAssignment(ctx, supervisorUser, []identity.Role{identity.RoleSupervisor}, schoolAssessment, assessment.AssignmentWrite{SchoolID: schoolA, ClassIDs: []string{classA}}); !errors.Is(err, assessment.ErrConflict) {
		t.Errorf("disabled module allowed assignment: %v", err)
	}
	if _, err := repo.SetAssignmentStatus(ctx, supervisorUser, []identity.Role{identity.RoleSupervisor}, fullClassBCreated.ID, assessment.AssignmentClosed); !errors.Is(err, assessment.ErrConflict) {
		t.Errorf("disabled module allowed assignment status mutation: %v", err)
	}
	if page, err := repo.ListAssignments(ctx, supervisorUser, []identity.Role{identity.RoleSupervisor}, schoolAssessment, 1, 100); err != nil || len(page.Items) != 0 {
		t.Errorf("disabled module leaked assignments: %d %v", len(page.Items), err)
	}
	if _, err := db.Exec(ctx, `UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1::uuid`, contractA); err != nil {
		t.Fatal(err)
	}
	// 8. Challenge 2: validateRefs blocks cross-school / foreign-teacher / unapproved-platform question embedding.
	const path1 = "20000000-0000-4000-8000-000000000061"
	const subj1 = "20000000-0000-4000-8000-000000000062"
	const qPlatformApproved = "20000000-0000-4000-8000-000000000071"
	const qPlatformDraft = "20000000-0000-4000-8000-000000000072"
	const qSchoolA = "20000000-0000-4000-8000-000000000073"
	const qSchoolB = "20000000-0000-4000-8000-000000000074"
	const qTeacherA = "20000000-0000-4000-8000-000000000075"
	const qTeacherB = "20000000-0000-4000-8000-000000000076"

	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO paths(id, code, name, status) VALUES ($1::uuid, 'P1', 'مسار', 'active')`, []any{path1}},
		{`INSERT INTO subjects(id, path_id, code, name, status) VALUES ($1::uuid, $2::uuid, 'S1', 'مادة', 'active')`, []any{subj1, path1}},
		{
			`INSERT INTO questions(id, question_code, current_version, workflow_status, owner_type, owner_id, path_id, subject_id) VALUES
			  ($1::uuid, 'Q-PLAT-OK', 1, 'approved', 'platform', NULL, $7::uuid, $8::uuid),
			  ($2::uuid, 'Q-PLAT-DR', 1, 'draft', 'platform', NULL, $7::uuid, $8::uuid),
			  ($3::uuid, 'Q-SCH-A', 1, 'approved', 'school', $9::uuid, $7::uuid, $8::uuid),
			  ($4::uuid, 'Q-SCH-B', 1, 'approved', 'school', $10::uuid, $7::uuid, $8::uuid),
			  ($5::uuid, 'Q-TCH-A', 1, 'draft', 'teacher', $11::uuid, $7::uuid, $8::uuid),
			  ($6::uuid, 'Q-TCH-B', 1, 'approved', 'teacher', $12::uuid, $7::uuid, $8::uuid)`,
			[]any{qPlatformApproved, qPlatformDraft, qSchoolA, qSchoolB, qTeacherA, qTeacherB, path1, subj1, schoolA, schoolB, teacherUser, foreignTeacher},
		},
		{
			`INSERT INTO question_versions(question_id, version, question_type, text_content, correct_option_index) VALUES
			  ($1::uuid, 1, 'mcq', 'plat ok', 0),
			  ($2::uuid, 1, 'mcq', 'plat draft', 0),
			  ($3::uuid, 1, 'mcq', 'sch A', 0),
			  ($4::uuid, 1, 'mcq', 'sch B', 0),
			  ($5::uuid, 1, 'mcq', 'tch A', 0),
			  ($6::uuid, 1, 'mcq', 'tch B', 0)`,
			[]any{qPlatformApproved, qPlatformDraft, qSchoolA, qSchoolB, qTeacherA, qTeacherB},
		},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}

	makeWrite := func(code string, ownerType assessment.OwnerType, ownerUser, ownerSchool, qID string) assessment.Write {
		return assessment.Write{
			Code:          code,
			OwnerType:     ownerType,
			OwnerUserID:   ownerUser,
			OwnerSchoolID: ownerSchool,
			Version: assessment.Version{
				Title:        code,
				PathID:       path1,
				SubjectID:    subj1,
				Kind:         assessment.KindNormal,
				AccessType:   assessment.AccessPrivate,
				NormalMode:   assessment.ModeExam,
				MaxAttempts:  1,
				PassingScore: 50,
				OptionLayout: "auto",
				Presentation: []byte(`{}`),
			},
			Questions: []assessment.QuestionPlacement{{QuestionID: qID, QuestionVersion: 1, SortOrder: 0, Points: 1}},
		}
	}

	if _, err := repo.Create(ctx, directorUser, makeWrite("SCH-OK-PLAT", assessment.OwnerSchool, "", schoolA, qPlatformApproved)); err != nil {
		t.Fatalf("school should embed approved platform question: %v", err)
	}
	if _, err := repo.Create(ctx, directorUser, makeWrite("SCH-OK-OWN", assessment.OwnerSchool, "", schoolA, qSchoolA)); err != nil {
		t.Fatalf("school should embed own school question: %v", err)
	}
	for _, badQ := range []string{qPlatformDraft, qSchoolB, qTeacherA, qTeacherB} {
		if _, err := repo.Create(ctx, directorUser, makeWrite("SCH-BAD-"+badQ[:8], assessment.OwnerSchool, "", schoolA, badQ)); !errors.Is(err, assessment.ErrConflict) {
			t.Fatalf("school should NOT embed %s: err=%v want ErrConflict", badQ, err)
		}
	}
	if _, err := repo.Create(ctx, teacherUser, makeWrite("TCH-OK-OWN", assessment.OwnerTeacher, teacherUser, "", qTeacherA)); err != nil {
		t.Fatalf("teacher should embed own question: %v", err)
	}
	for _, badQ := range []string{qPlatformDraft, qSchoolA, qTeacherB} {
		if _, err := repo.Create(ctx, teacherUser, makeWrite("TCH-BAD-"+badQ[:8], assessment.OwnerTeacher, teacherUser, "", badQ)); !errors.Is(err, assessment.ErrConflict) {
			t.Fatalf("teacher should NOT embed %s: err=%v want ErrConflict", badQ, err)
		}
	}

	// Verify teacher-scoped List with OwnerSchoolID returns assigned School A assessments
	// and blocks unassigned, School B, and revoked-membership access.
	const (
		classA1 = "00000000-0000-4000-8000-000000000301"
		classA2 = "00000000-0000-4000-8000-000000000302"
	)
	for _, cid := range []string{classA1, classA2} {
		if _, err := db.Exec(ctx, `INSERT INTO classes (id, school_id, code, name, status) VALUES ($1::uuid, $2::uuid, $3, $4, 'active')`, cid, schoolA, "CLS-"+cid[len(cid)-3:], "Class "+cid[len(cid)-3:]); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(ctx, `INSERT INTO teaching_assignments (school_id, teacher_id, class_id, status) VALUES ($1::uuid, $2::uuid, $3::uuid, 'active')`, schoolA, teacherUser, classA1); err != nil {
		t.Fatal(err)
	}
	schAssigned, err := repo.Create(ctx, directorUser, makeWrite("SCH-LIST-ASSIGNED", assessment.OwnerSchool, "", schoolA, qSchoolA))
	if err != nil {
		t.Fatal(err)
	}
	schUnassigned, err := repo.Create(ctx, directorUser, makeWrite("SCH-LIST-UNASSIGNED", assessment.OwnerSchool, "", schoolA, qSchoolA))
	if err != nil {
		t.Fatal(err)
	}
	// School B intentionally has no contract; a platform admin can seed
	// the independent foreign-school fixture without giving its teacher any
	// staff authoring authority.
	const fixtureAdmin = "20000000-0000-4000-8000-000000000019"
	if _, err := db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,'scope-admin@example.invalid','Fixture Admin','x','active')`, fixtureAdmin); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'admin')`, fixtureAdmin); err != nil {
		t.Fatal(err)
	}
	schBOnly, err := repo.Create(ctx, fixtureAdmin, makeWrite("SCH-LIST-B", assessment.OwnerSchool, "", schoolB, qSchoolB))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `
		WITH ins AS (
			INSERT INTO assessment_assignments (assessment_id, assessment_version, school_id, status, created_by)
			VALUES ($1::uuid, 1, $2::uuid, 'active', $3::uuid)
			RETURNING id
		)
		INSERT INTO assessment_assignment_classes (assignment_id, class_id)
		SELECT id, $4::uuid FROM ins
	`, schAssigned.ID, schoolA, directorUser, classA1); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `
		WITH ins AS (
			INSERT INTO assessment_assignments (assessment_id, assessment_version, school_id, status, created_by)
			VALUES ($1::uuid, 1, $2::uuid, 'active', $3::uuid)
			RETURNING id
		)
		INSERT INTO assessment_assignment_classes (assignment_id, class_id)
		SELECT id, $4::uuid FROM ins
	`, schUnassigned.ID, schoolA, directorUser, classA2); err != nil {
		t.Fatal(err)
	}

	if _, err := db.Exec(ctx, `INSERT INTO school_memberships (school_id, user_id, role, status) VALUES ($1::uuid, $2::uuid, 'teacher', 'active')`, schoolA, teacherUser); err != nil {
		t.Fatal(err)
	}

	pageA, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, PathID: path1, OwnerSchoolID: schoolA, TeacherScopeUserID: teacherUser})
	if err != nil {
		t.Fatalf("teacher list schoolA failed: %v", err)
	}
	if len(pageA.Items) != 1 || pageA.Items[0].ID != schAssigned.ID {
		t.Fatalf("expected only assigned schoolA assessment %s, got %+v", schAssigned.ID, pageA.Items)
	}

	pageB, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, PathID: path1, OwnerSchoolID: schoolB, TeacherScopeUserID: teacherUser})
	if err != nil {
		t.Fatalf("teacher list schoolB failed: %v", err)
	}
	if len(pageB.Items) != 0 {
		t.Fatalf("expected 0 items for unassigned schoolB (including %s), got %+v", schBOnly.ID, pageB.Items)
	}

	if _, err := db.Exec(ctx, `UPDATE school_memberships SET status = 'revoked' WHERE school_id = $1::uuid AND user_id = $2::uuid`, schoolA, teacherUser); err != nil {
		t.Fatal(err)
	}
	pageRevoked, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, PathID: path1, OwnerSchoolID: schoolA, TeacherScopeUserID: teacherUser})
	if err != nil {
		t.Fatalf("teacher list after revoke failed: %v", err)
	}
	if len(pageRevoked.Items) != 0 {
		t.Fatalf("expected 0 items after membership revoked, got %+v", pageRevoked.Items)
	}

	// Re-activate membership and test subject mismatch, inactive teaching assignment, and archived class
	if _, err := db.Exec(ctx, `UPDATE school_memberships SET status = 'active' WHERE school_id = $1::uuid AND user_id = $2::uuid`, schoolA, teacherUser); err != nil {
		t.Fatal(err)
	}
	const subjOther = "00000000-0000-4000-8000-000000000399"
	if _, err := db.Exec(ctx, `INSERT INTO subjects(id, path_id, code, name, status) VALUES($1::uuid, $2::uuid, 'SUB-OTHER', 'مادة أخرى', 'active')`, subjOther, path1); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE teaching_assignments SET subject_id = $1::uuid WHERE school_id = $2::uuid AND teacher_id = $3::uuid AND class_id = $4::uuid`, subjOther, schoolA, teacherUser, classA1); err != nil {
		t.Fatal(err)
	}
	pageWrongSubj, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, PathID: path1, OwnerSchoolID: schoolA, TeacherScopeUserID: teacherUser})
	if err != nil || len(pageWrongSubj.Items) != 0 {
		t.Fatalf("expected 0 items for wrong subject in same class, got %+v err=%v", pageWrongSubj.Items, err)
	}
	if _, err := db.Exec(ctx, `UPDATE teaching_assignments SET subject_id = $1::uuid, status = 'ended' WHERE school_id = $2::uuid AND teacher_id = $3::uuid AND class_id = $4::uuid`, subj1, schoolA, teacherUser, classA1); err != nil {
		t.Fatal(err)
	}
	pageEndedTA, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, PathID: path1, OwnerSchoolID: schoolA, TeacherScopeUserID: teacherUser})
	if err != nil || len(pageEndedTA.Items) != 0 {
		t.Fatalf("expected 0 items for ended teaching assignment, got %+v err=%v", pageEndedTA.Items, err)
	}
	// End the original class teaching assignment too. Otherwise it remains a
	// valid class-wide scope and invalidates the explicit-revocation fixture.
	if _, err := db.Exec(ctx, `UPDATE teaching_assignments SET status = 'ended' WHERE school_id = $1::uuid AND teacher_id = $2::uuid AND class_id = $3::uuid`, schoolA, teacherUser, classA); err != nil {
		t.Fatal(err)
	}
	// Explicit assessment assignment also needs current teaching scope. An ended
	// teaching assignment cannot be bypassed by the assessment's assigned_teacher_id.
	if _, err := db.Exec(ctx, `UPDATE assessments SET assigned_teacher_id = $1::uuid WHERE id = $2::uuid`, teacherUser, schUnassigned.ID); err != nil {
		t.Fatal(err)
	}
	pageEndedExplicit, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, PathID: path1, OwnerSchoolID: schoolA, TeacherScopeUserID: teacherUser})
	if err != nil || len(pageEndedExplicit.Items) != 0 {
		t.Fatalf("expected no explicitly assigned assessment without active teaching scope, got %+v err=%v", pageEndedExplicit.Items, err)
	}
	if _, err := db.Exec(ctx, `UPDATE teaching_assignments SET status = 'active' WHERE school_id = $1::uuid AND teacher_id = $2::uuid AND class_id = $3::uuid`, schoolA, teacherUser, classA1); err != nil {
		t.Fatal(err)
	}
	pageMatching, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, PathID: path1, OwnerSchoolID: schoolA, TeacherScopeUserID: teacherUser})
	if err != nil || len(pageMatching.Items) != 2 {
		t.Fatalf("expected explicit assessment and class-assigned assessment with matching active subject, got %+v err=%v", pageMatching.Items, err)
	}
	if _, err := db.Exec(ctx, `UPDATE assessments SET assigned_teacher_id = NULL WHERE id = $1::uuid`, schUnassigned.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE teaching_assignments SET status = 'ended' WHERE school_id = $1::uuid AND teacher_id = $2::uuid AND class_id = $3::uuid`, schoolA, teacherUser, classA1); err != nil {
		t.Fatal(err)
	}
	// created_by alone without assignment or assigned_teacher_id must not expose school assessment
	if _, err := db.Exec(ctx, `UPDATE assessments SET created_by = $1::uuid WHERE id = $2::uuid`, teacherUser, schUnassigned.ID); err != nil {
		t.Fatal(err)
	}
	pageCreatedByOnly, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, PathID: path1, OwnerSchoolID: schoolA, TeacherScopeUserID: teacherUser})
	if err != nil || len(pageCreatedByOnly.Items) != 0 {
		t.Fatalf("expected 0 items for unassigned created_by assessment, got %+v err=%v", pageCreatedByOnly.Items, err)
	}
	if _, err := db.Exec(ctx, `UPDATE teaching_assignments SET status = 'active' WHERE school_id = $1::uuid AND teacher_id = $2::uuid AND class_id = $3::uuid`, schoolA, teacherUser, classA1); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE classes SET status = 'archived' WHERE id = $1::uuid`, classA1); err != nil {
		t.Fatal(err)
	}
	pageArchivedClass, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, PathID: path1, OwnerSchoolID: schoolA, TeacherScopeUserID: teacherUser})
	if err != nil || len(pageArchivedClass.Items) != 0 {
		t.Fatalf("expected 0 items for archived class, got %+v err=%v", pageArchivedClass.Items, err)
	}
}
