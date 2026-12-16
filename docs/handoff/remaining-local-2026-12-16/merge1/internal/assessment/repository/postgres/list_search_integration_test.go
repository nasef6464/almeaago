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

// Searching the assessment list by title or code must return matches
// instead of a server error.
func TestListSearchByTitleAndCode(t *testing.T) {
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

	for _, table := range []string{"users", "paths", "subjects", "assessments", "assessment_versions"} {
		if _, err := db.Exec(ctx, "CREATE TEMP TABLE "+table+" (LIKE public."+table+" INCLUDING ALL)"); err != nil {
			t.Fatal(err)
		}
	}
	const (
		authorID = "22000000-0000-4000-8000-000000000001"
		pathID   = "22000000-0000-4000-8000-000000000031"
		examID   = "22000000-0000-4000-8000-000000000041"
	)
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id, email, name, password_hash, status)
			VALUES ($1::uuid, 'author-search@example.invalid', 'Author', 'x', 'active')`, []any{authorID}},
		{`INSERT INTO paths(id, code, name, status) VALUES ($1::uuid, 'SRCH-P', 'Path', 'active')`, []any{pathID}},
		{`INSERT INTO assessments(id, assessment_code, owner_type, created_by)
			VALUES ($1::uuid, 'SRCH-EXAM-1', 'platform', $2::uuid)`, []any{examID, authorID}},
		{`INSERT INTO assessment_versions(assessment_id, version, title, path_id, assessment_kind, access_type, created_by)
			VALUES ($1::uuid, 1, 'اختبار البحث بالعنوان', $2::uuid, 'normal', 'private', $3::uuid)`,
			[]any{examID, pathID, authorID}},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}

	repo := New(db, operationspg.NewAuditWriter())
	for _, search := range []string{"البحث بالعنوان", "SRCH-EXAM"} {
		page, err := repo.List(ctx, assessment.ListQuery{Page: 1, Limit: 50, Search: search})
		if err != nil {
			t.Fatalf("search %q must not fail: %v", search, err)
		}
		if len(page.Items) != 1 || page.Items[0].ID != examID {
			t.Fatalf("search %q must return the matching assessment, got %+v", search, page.Items)
		}
	}
}
