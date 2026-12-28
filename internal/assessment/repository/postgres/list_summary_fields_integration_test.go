package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// List cards must agree with the preview: question count of the current
// version, its time limit, and targeted class names from active assignments
// restricted to the owner school (a foreign school's class never leaks).
func TestListSummaryCardFields(t *testing.T) {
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
		"users", "paths", "subjects", "schools", "classes", "questions",
		"assessments", "assessment_versions", "assessment_version_questions",
		"assessment_assignments", "assessment_assignment_classes",
		"assessment_learning_placements", "school_memberships", "school_supervisor_scopes",
	} {
		if _, err := db.Exec(ctx, "CREATE TEMP TABLE "+table+" (LIKE public."+table+" INCLUDING ALL)"); err != nil {
			t.Fatal(err)
		}
	}
	const (
		authorID    = "23000000-0000-4000-8000-000000000001"
		pathID      = "23000000-0000-4000-8000-000000000031"
		schoolID    = "23000000-0000-4000-8000-000000000051"
		foreignID   = "23000000-0000-4000-8000-000000000052"
		classID     = "23000000-0000-4000-8000-000000000061"
		foreignCls  = "23000000-0000-4000-8000-000000000062"
		closedCls   = "23000000-0000-4000-8000-000000000063"
		examID      = "23000000-0000-4000-8000-000000000041"
		assignID    = "23000000-0000-4000-8000-000000000071"
		foreignAsg  = "23000000-0000-4000-8000-000000000072"
		closedAsg   = "23000000-0000-4000-8000-000000000073"
		questionOne = "23000000-0000-4000-8000-000000000081"
		questionTwo = "23000000-0000-4000-8000-000000000082"
	)
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id, email, name, password_hash, status)
			VALUES ($1::uuid, 'author-card@example.invalid', 'Author', 'x', 'active')`, []any{authorID}},
		{`INSERT INTO paths(id, code, name, status) VALUES ($1::uuid, 'CARD-P', 'Path', 'active')`, []any{pathID}},
		{`INSERT INTO schools(id, code, name, status) VALUES ($1::uuid, 'CARD-S', 'School', 'active'), ($2::uuid, 'CARD-F', 'Foreign', 'active')`, []any{schoolID, foreignID}},
		{`INSERT INTO classes(id, school_id, code, name, status) VALUES
			($1::uuid, $4::uuid, 'A', 'أول ثانوي أ', 'active'),
			($2::uuid, $5::uuid, 'B', 'فصل مدرسة أخرى', 'active'),
			($3::uuid, $4::uuid, 'C', 'فصل تكليف مغلق', 'active')`, []any{classID, foreignCls, closedCls, schoolID, foreignID}},
		{`INSERT INTO assessments(id, assessment_code, owner_type, owner_school_id, created_by, current_version, published_version, is_visible)
			VALUES ($1::uuid, 'CARD-EXAM-1', 'school', $2::uuid, $3::uuid, 2, 2, true)`, []any{examID, schoolID, authorID}},
		{`INSERT INTO assessment_versions(assessment_id, version, title, path_id, assessment_kind, access_type, time_limit_seconds, created_by)
			VALUES ($1::uuid, 1, 'قديم', $2::uuid, 'normal', 'private', 600, $3::uuid),
			       ($1::uuid, 2, 'اختبار البطاقة', $2::uuid, 'normal', 'private', 2700, $3::uuid)`, []any{examID, pathID, authorID}},
		{`INSERT INTO questions(id, question_code, owner_type, created_by)
			VALUES ($1::uuid, 'CARD-Q1', 'platform', $3::uuid), ($2::uuid, 'CARD-Q2', 'platform', $3::uuid)`, []any{questionOne, questionTwo, authorID}},
		{`INSERT INTO assessment_version_questions(assessment_id, assessment_version, question_id, question_version, sort_order)
			VALUES ($1::uuid, 1, $2::uuid, 1, 0),
			       ($1::uuid, 2, $2::uuid, 1, 0),
			       ($1::uuid, 2, $3::uuid, 1, 1)`, []any{examID, questionOne, questionTwo}},
		{`INSERT INTO assessment_assignments(id, assessment_id, assessment_version, school_id, status, created_by)
			VALUES ($1::uuid, $4::uuid, 2, $5::uuid, 'active', $7::uuid),
			       ($2::uuid, $4::uuid, 2, $6::uuid, 'active', $7::uuid),
			       ($3::uuid, $4::uuid, 2, $5::uuid, 'closed', $7::uuid)`, []any{assignID, foreignAsg, closedAsg, examID, schoolID, foreignID, authorID}},
		{`INSERT INTO assessment_assignment_classes(assignment_id, class_id)
			VALUES ($1::uuid, $4::uuid), ($2::uuid, $5::uuid), ($3::uuid, $6::uuid)`, []any{assignID, foreignAsg, closedAsg, classID, foreignCls, closedCls}},
		{`INSERT INTO assessment_learning_placements(id, assessment_id, assessment_version, slot, path_id, is_visible)
			VALUES ('23000000-0000-4000-8000-000000000091', $1::uuid, 2, 'tests', $2::uuid, true),
			       ('23000000-0000-4000-8000-000000000092', $1::uuid, 1, 'tests', $2::uuid, true)`, []any{examID, pathID}},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}

	repo := New(db, operationspg.NewAuditWriter())
	page, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, OwnerSchoolID: schoolID})
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 1 {
		t.Fatalf("expected one summary, got %+v", page.Items)
	}
	item := page.Items[0]
	if item.QuestionCount != 2 {
		t.Fatalf("questionCount must count current version only, got %d", item.QuestionCount)
	}
	if item.TimeLimitSeconds == nil || *item.TimeLimitSeconds != 2700 {
		t.Fatalf("timeLimitSeconds must come from current version, got %v", item.TimeLimitSeconds)
	}
	if len(item.TargetClassNames) != 1 || item.TargetClassNames[0] != "أول ثانوي أ" {
		t.Fatalf("targetClassNames must hold only active owner-school classes, got %v", item.TargetClassNames)
	}
	if !item.IsVisible || item.PlacementCount != 1 {
		t.Fatalf("visibility/placement count must reflect published version only: visible=%v placements=%d", item.IsVisible, item.PlacementCount)
	}
	for _, tc := range []struct {
		class string
		count int
	}{{classID, 1}, {foreignCls, 0}, {closedCls, 0}} {
		filtered, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 25, OwnerSchoolID: schoolID, ClassID: tc.class})
		if err != nil || len(filtered.Items) != tc.count {
			t.Fatalf("exact class filter count=%d: %v %+v", tc.count, err, filtered)
		}
	}
	if _, err := db.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'supervisor','active')`, schoolID, authorID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1::uuid,$2::uuid,'class',$3::uuid,'active')`, schoolID, authorID, closedCls); err != nil {
		t.Fatal(err)
	}
	scoped, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 25, OwnerSchoolID: schoolID, ClassID: classID, SupervisorScopeUserID: authorID})
	if err != nil || len(scoped.Items) != 0 {
		t.Fatalf("supervisor class filter must not return outside delegation: %v %+v", err, scoped)
	}
	scoped, err = repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 25, OwnerSchoolID: schoolID, SupervisorScopeUserID: authorID})
	if err != nil || len(scoped.Items) != 1 || len(scoped.Items[0].TargetClassNames) != 0 {
		t.Fatalf("school exam catalog must not expose outside class names: %v %+v", err, scoped)
	}

}
