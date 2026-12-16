package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// A teacher-owned private school draft publishes atomically to the exact
// selected class, pinning its question version and creating the school
// assignment students will see.
func TestSchoolDraftPublicationPostgres(t *testing.T) {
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
		"users", "user_roles", "schools", "school_memberships", "classes", "teaching_assignments",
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
		teacherID  = "23000000-0000-4000-8000-000000000001"
		schoolID   = "23000000-0000-4000-8000-000000000011"
		classID    = "23000000-0000-4000-8000-000000000021"
		pathID     = "23000000-0000-4000-8000-000000000031"
		subjectID  = "23000000-0000-4000-8000-000000000032"
		questionID = "23000000-0000-4000-8000-000000000041"
	)
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id, email, name, password_hash, status) VALUES ($1::uuid, 'teacher-publish@example.invalid', 'Teacher', 'x', 'active')`, []any{teacherID}},
		{`INSERT INTO user_roles(user_id, role) VALUES ($1::uuid, 'teacher')`, []any{teacherID}},
		{`INSERT INTO schools(id, code, name, status) VALUES ($1::uuid, 'PUB-A', 'School A', 'active')`, []any{schoolID}},
		{`INSERT INTO classes(id, school_id, code, name, status) VALUES ($1::uuid, $2::uuid, 'PUB-C', 'Class A', 'active')`, []any{classID, schoolID}},
		{`INSERT INTO school_memberships(school_id, user_id, role, status) VALUES ($1::uuid, $2::uuid, 'teacher', 'active')`, []any{schoolID, teacherID}},
		{`INSERT INTO paths(id, code, name, status) VALUES ($1::uuid, 'PUB-P', 'Path', 'active')`, []any{pathID}},
		{`INSERT INTO subjects(id, path_id, code, name, status) VALUES ($1::uuid, $2::uuid, 'PUB-S', 'Subject', 'active')`, []any{subjectID, pathID}},
		{`INSERT INTO teaching_assignments(school_id, teacher_id, class_id, subject_id, status) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'active')`, []any{schoolID, teacherID, classID, subjectID}},
		{`INSERT INTO questions(id, question_code, current_version, workflow_status, owner_type, owner_id, path_id, subject_id) VALUES ($1::uuid, 'PUB-Q', 1, 'approved', 'school', $2::uuid, $3::uuid, $4::uuid)`, []any{questionID, schoolID, pathID, subjectID}},
		{`INSERT INTO question_versions(question_id, version, question_type, text_content, correct_option_index) VALUES ($1::uuid, 1, 'mcq', 'q', 0)`, []any{questionID}},
		{`INSERT INTO question_options(question_id, version, option_index, option_text) VALUES ($1::uuid, 1, 0, 'a')`, []any{questionID}},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}
	repo := New(db, operationspg.NewAuditWriter())
	created, err := repo.Create(ctx, teacherID, assessment.Write{
		Code: "PUB-DRAFT", OwnerType: assessment.OwnerTeacher, OwnerUserID: teacherID,
		SchoolDraftSchoolID: schoolID,
		Version:             assessment.Version{Title: "School draft", PathID: pathID, SubjectID: subjectID, Kind: assessment.KindNormal, AccessType: assessment.AccessPrivate, NormalMode: assessment.ModeExam, MaxAttempts: 1, PassingScore: 50, OptionLayout: "auto", Presentation: []byte(`{}`)},
		Questions:           []assessment.QuestionPlacement{{QuestionID: questionID, QuestionVersion: 1, SortOrder: 0, Points: 1}},
	})
	if err != nil {
		t.Fatalf("create school draft: %v", err)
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
