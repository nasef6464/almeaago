package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// School draft publication is an explicit, atomic, scoped action. These tests
// exercise the real PostgreSQL transaction: only selected/assigned classes are
// accepted, stale revisions and unapproved learner-facing questions roll back,
// and the supervisor school scope follows the same content gate.
func TestSchoolDraftPublicationPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies public migrations")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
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
		"users", "user_roles", "schools", "school_memberships",
		"school_membership_permissions", "school_contracts", "school_contract_modules",
		"school_supervisor_scopes", "classes", "teaching_assignments",
		"paths", "subjects", "questions", "question_versions", "question_options",
		"assessments", "assessment_versions", "assessment_sections", "assessment_version_questions",
		"assessment_attempts", "assessment_results",
		"audit_logs", "assessment_assignments", "assessment_assignment_classes",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatal(err)
		}
	}

	const (
		teacherID    = "23000000-0000-4000-8000-000000000001"
		supervisorID = "23000000-0000-4000-8000-000000000002"
		schoolID     = "23000000-0000-4000-8000-000000000011"
		classID      = "23000000-0000-4000-8000-000000000021"
		pathID       = "23000000-0000-4000-8000-000000000031"
		subjectID    = "23000000-0000-4000-8000-000000000032"
		qSchool      = "23000000-0000-4000-8000-000000000041"
		qTeacher     = "23000000-0000-4000-8000-000000000042"
	)
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id, email, name, password_hash, status) VALUES
			($1::uuid, 'teacher-publish@example.invalid', 'Teacher', 'x', 'active'),
			($2::uuid, 'supervisor-publish@example.invalid', 'Supervisor', 'x', 'active')`, []any{teacherID, supervisorID}},
		{`INSERT INTO user_roles(user_id, role) VALUES ($1::uuid, 'teacher'), ($2::uuid, 'supervisor')`, []any{teacherID, supervisorID}},
		{`INSERT INTO schools(id, code, name, status) VALUES ($1::uuid, 'PUB-A', 'School A', 'active')`, []any{schoolID}},
		{`INSERT INTO classes(id, school_id, code, name, status) VALUES ($1::uuid, $2::uuid, 'PUB-C', 'Class A', 'active')`, []any{classID, schoolID}},
		{`INSERT INTO school_memberships(school_id, user_id, role, status) VALUES ($1::uuid, $2::uuid, 'teacher', 'active'), ($1::uuid, $3::uuid, 'supervisor', 'active')`, []any{schoolID, teacherID, supervisorID}},
		{`INSERT INTO school_supervisor_scopes(school_id, supervisor_user_id, scope_type, status) VALUES ($1::uuid, $2::uuid, 'school', 'active')`, []any{schoolID, supervisorID}},
		{`INSERT INTO paths(id, code, name, status) VALUES ($1::uuid, 'PUB-P', 'Path', 'active')`, []any{pathID}},
		{`INSERT INTO subjects(id, path_id, code, name, status) VALUES ($1::uuid, $2::uuid, 'PUB-S', 'Subject', 'active')`, []any{subjectID, pathID}},
		{`INSERT INTO teaching_assignments(school_id, teacher_id, class_id, subject_id, status) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'active')`, []any{schoolID, teacherID, classID, subjectID}},
		{`INSERT INTO questions(id, question_code, current_version, workflow_status, owner_type, owner_id, path_id, subject_id) VALUES
			($1::uuid, 'PUB-Q-SCHOOL', 1, 'approved', 'school', $2::uuid, $3::uuid, $4::uuid),
			($5::uuid, 'PUB-Q-TEACHER', 1, 'approved', 'teacher', $6::uuid, $3::uuid, $4::uuid)`, []any{qSchool, schoolID, pathID, subjectID, qTeacher, teacherID}},
		{`INSERT INTO question_versions(question_id, version, question_type, text_content, correct_option_index) VALUES
			($1::uuid, 1, 'mcq', 'q1', 0), ($2::uuid, 1, 'mcq', 'q2', 0)`, []any{qSchool, qTeacher}},
		{`INSERT INTO question_options(question_id, version, option_index, option_text) VALUES
			($1::uuid, 1, 0, 'a'), ($2::uuid, 1, 0, 'a')`, []any{qSchool, qTeacher}},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}
	repo := New(db, operationspg.NewAuditWriter())
	version := assessment.Version{Title: "School draft", PathID: pathID, SubjectID: subjectID, Kind: assessment.KindNormal, AccessType: assessment.AccessPrivate, NormalMode: assessment.ModeExam, MaxAttempts: 1, PassingScore: 50, OptionLayout: "auto", Presentation: []byte("{}")}
	created, err := repo.Create(ctx, teacherID, assessment.Write{
		Code: "PUB-DRAFT", OwnerType: assessment.OwnerTeacher, OwnerUserID: teacherID,
		SchoolDraftSchoolID: schoolID,
		Version:             version,
		Questions: []assessment.QuestionPlacement{
			{QuestionID: qSchool, QuestionVersion: 1, SortOrder: 0, Points: 1},
			{QuestionID: qTeacher, QuestionVersion: 1, SortOrder: 1, Points: 1},
		},
	})
	if err != nil {
		t.Fatalf("create school draft: %v", err)
	}
	assignmentCount := func(assessmentID string) int {
		var n int
		if err := db.QueryRow(ctx, `SELECT count(*) FROM assessment_assignments WHERE assessment_id=$1::uuid`, assessmentID).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}

	// Wrong class: no row may be published or assigned.
	if err := repo.PublishSchoolDraft(ctx, teacherID, created.ID, created.Revision, assessment.OwnerTeacher, []string{"23000000-0000-4000-8000-000000000029"}); err == nil {
		t.Fatal("publishing to an unassigned class must conflict")
	}
	if assignmentCount(created.ID) != 0 {
		t.Fatal("failed class scope must roll back the assignment")
	}
	if err := repo.PublishSchoolDraft(ctx, teacherID, created.ID, created.Revision+1, assessment.OwnerTeacher, []string{classID}); err == nil {
		t.Fatal("stale revision must conflict")
	}
	if assignmentCount(created.ID) != 0 {
		t.Fatal("stale revision must not assign")
	}

	// Teacher-owned questions are allowed to be saved in a draft, but learner-
	// facing publication requires every included question to be approved.
	if _, err := db.Exec(ctx, `UPDATE questions SET workflow_status='pending_review' WHERE id=$1::uuid`, qTeacher); err != nil {
		t.Fatal(err)
	}
	if err := repo.PublishSchoolDraft(ctx, teacherID, created.ID, created.Revision, assessment.OwnerTeacher, []string{classID}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("unapproved teacher-owned question must conflict at publish, got %v", err)
	}
	if assignmentCount(created.ID) != 0 {
		t.Fatal("unapproved teacher question must not assign")
	}
	if _, err := db.Exec(ctx, `UPDATE questions SET workflow_status='approved' WHERE id=$1::uuid`, qTeacher); err != nil {
		t.Fatal(err)
	}

	// The school bank cannot bypass its own review state either.
	if _, err := db.Exec(ctx, `UPDATE questions SET workflow_status='rejected' WHERE id=$1::uuid`, qSchool); err != nil {
		t.Fatal(err)
	}
	if err := repo.PublishSchoolDraft(ctx, teacherID, created.ID, created.Revision, assessment.OwnerTeacher, []string{classID}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("unapproved school-owned question must conflict at publish, got %v", err)
	}
	if assignmentCount(created.ID) != 0 {
		t.Fatal("unapproved school question must not assign")
	}
	if _, err := db.Exec(ctx, `UPDATE questions SET workflow_status='approved' WHERE id=$1::uuid`, qSchool); err != nil {
		t.Fatal(err)
	}

	if err := repo.PublishSchoolDraft(ctx, teacherID, created.ID, created.Revision, assessment.OwnerTeacher, []string{classID}); err != nil {
		t.Fatalf("publish school draft: %v", err)
	}
	var workflow string
	var published bool
	if err := db.QueryRow(ctx, `SELECT workflow_status, is_published FROM assessments WHERE id=$1::uuid`, created.ID).Scan(&workflow, &published); err != nil || workflow != "approved" || !published {
		t.Fatalf("published assessment state = (%s,%v) err=%v", workflow, published, err)
	}
	var assignments int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM assessment_assignments aa JOIN assessment_assignment_classes aac ON aac.assignment_id=aa.id WHERE aa.assessment_id=$1::uuid AND aa.school_id=$2::uuid AND aac.class_id=$3::uuid`, created.ID, schoolID, classID).Scan(&assignments); err != nil || assignments != 1 {
		t.Fatalf("published class assignment count=%d err=%v", assignments, err)
	}

	// Supervisor path: same authoritative scope/read gate, both before and at publication.
	supVersion := version
	supVersion.Title = "Supervisor school draft"
	sup, err := repo.Create(ctx, supervisorID, assessment.Write{
		Code: "PUB-SUP-DRAFT", OwnerType: assessment.OwnerSchool, OwnerSchoolID: schoolID,
		Version:   supVersion,
		Questions: []assessment.QuestionPlacement{{QuestionID: qSchool, QuestionVersion: 1, SortOrder: 0, Points: 1}},
	})
	if err != nil {
		t.Fatalf("create supervisor school draft: %v", err)
	}
	classes, err := repo.SupervisorPublicationClasses(ctx, supervisorID, schoolID)
	if err != nil || len(classes) != 1 || classes[0].ID != classID {
		t.Fatalf("supervisor publication classes=%+v err=%v", classes, err)
	}
	// An active stale delegation is not authority after membership revocation.
	if _, err := db.Exec(ctx, `UPDATE school_memberships SET status='revoked' WHERE school_id=$1::uuid AND user_id=$2::uuid AND role='supervisor'`, schoolID, supervisorID); err != nil {
		t.Fatal(err)
	}
	if classes, err := repo.SupervisorPublicationClasses(ctx, supervisorID, schoolID); err != nil || len(classes) != 0 {
		t.Fatalf("revoked supervisor publication classes=%+v err=%v", classes, err)
	}
	if err := repo.PublishSchoolDraft(ctx, supervisorID, sup.ID, sup.Revision, assessment.OwnerSchool, []string{classID}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("revoked supervisor cannot publish, got %v", err)
	}
	if assignmentCount(sup.ID) != 0 {
		t.Fatal("revoked supervisor must not assign")
	}
	if err := db.QueryRow(ctx, `SELECT workflow_status,is_published FROM assessments WHERE id=$1::uuid`, sup.ID).Scan(&workflow, &published); err != nil || workflow != "draft" || published {
		t.Fatalf("revoked supervisor changed draft: %s %v %v", workflow, published, err)
	}
	if _, err := db.Exec(ctx, `UPDATE school_memberships SET status='active' WHERE school_id=$1::uuid AND user_id=$2::uuid AND role='supervisor'`, schoolID, supervisorID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE questions SET workflow_status='rejected' WHERE id=$1::uuid`, qSchool); err != nil {
		t.Fatal(err)
	}
	if err := repo.PublishSchoolDraft(ctx, supervisorID, sup.ID, sup.Revision, assessment.OwnerSchool, []string{classID}); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("supervisor unapproved school question must conflict at publish, got %v", err)
	}
	if assignmentCount(sup.ID) != 0 {
		t.Fatal("supervisor unapproved question must not assign")
	}
	if _, err := db.Exec(ctx, `UPDATE questions SET workflow_status='approved' WHERE id=$1::uuid`, qSchool); err != nil {
		t.Fatal(err)
	}
	if err := repo.PublishSchoolDraft(ctx, supervisorID, sup.ID, sup.Revision, assessment.OwnerSchool, []string{classID}); err != nil {
		t.Fatalf("supervisor publish school draft: %v", err)
	}
	if assignmentCount(sup.ID) != 1 {
		t.Fatalf("supervisor publication assignment count=%d want 1", assignmentCount(sup.ID))
	}

	results, err := repo.ListResults(ctx, "23000000-0000-4000-8000-0000000000ff", 1, 100)
	if err != nil {
		t.Fatalf("empty learner results query: %v", err)
	}
	if results.Items == nil {
		t.Fatal("empty learner results must serialize as an array, not null")
	}
	rawResults, err := json.Marshal(results)
	if err != nil || !strings.Contains(string(rawResults), `"items":[]`) {
		t.Fatalf("empty learner results JSON must expose items as []: %s err=%v", rawResults, err)
	}
}
