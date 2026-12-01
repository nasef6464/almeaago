package postgres

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestQuestionBankCanManageSchoolPostgres(t *testing.T) {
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

	for _, table := range []string{"schools", "school_memberships", "school_supervisor_scopes"} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatal(err)
		}
	}

	const schoolA = "30000000-0000-4000-8000-000000000001"
	const schoolB = "30000000-0000-4000-8000-000000000002"
	const archivedSchool = "30000000-0000-4000-8000-000000000003"
	const supervisorUser = "30000000-0000-4000-8000-000000000011"
	const directorUser = "30000000-0000-4000-8000-000000000012"
	const revokedSupervisor = "30000000-0000-4000-8000-000000000013"

	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{
			`INSERT INTO schools(id, code, name, status) VALUES
			  ($1::uuid, 'QB-A', 'مدرسة أ', 'active'),
			  ($2::uuid, 'QB-B', 'مدرسة ب', 'active'),
			  ($3::uuid, 'QB-ARC', 'مدرسة مؤرشفة', 'archived')`,
			[]any{schoolA, schoolB, archivedSchool},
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
			  ($1::uuid, $4::uuid, 'school', 'revoked')`,
			[]any{schoolA, supervisorUser, archivedSchool, revokedSupervisor},
		},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}

	repo := New(db, operationspg.NewAuditWriter())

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
		{"revoked supervisor denied", revokedSupervisor, schoolA, false},
	} {
		got, err := repo.CanManageSchool(ctx, tc.userID, tc.schoolID)
		if err != nil {
			t.Fatalf("%s: unexpected error: %v", tc.name, err)
		}
		if got != tc.want {
			t.Fatalf("%s: got %v want %v", tc.name, got, tc.want)
		}
	}
}
