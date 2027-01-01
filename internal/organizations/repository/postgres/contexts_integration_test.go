package postgres

import (
	"context"
	"net"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// S-1 (Instinct sift report, 2027-01-01): a supervisor membership without an
// active supervisor scope was listed as a school context, so the dashboard
// rendered while roster/classes answered 403. Contexts must align with
// CanAccessSchool: supervisor rows require an active scope.
func TestSchoolContextsSupervisorRequiresScopePostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated local DATABASE_URL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() {
		t.Fatal("isolated loopback PostgreSQL required")
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	const school = "00000000-0000-4000-8000-000000000101"
	const supervisor = "00000000-0000-4000-8000-000000000102"
	const director = "00000000-0000-4000-8000-000000000103"
	_, err = db.Exec(ctx, `
		CREATE TEMP TABLE schools(id uuid, name text, status text, metadata jsonb);
		CREATE TEMP TABLE school_memberships(id uuid, school_id uuid, user_id uuid, role text, status text);
		CREATE TEMP TABLE school_membership_permissions(membership_id uuid, permission text);
		CREATE TEMP TABLE school_contracts(id uuid, school_id uuid, status text, valid_from timestamptz, valid_until timestamptz, metadata jsonb);
		CREATE TEMP TABLE school_contract_modules(contract_id uuid, module_code text, enabled boolean);
		CREATE TEMP TABLE school_supervisor_scopes(school_id uuid, supervisor_user_id uuid, scope_type text, class_id uuid, status text);
		INSERT INTO schools VALUES ('`+school+`','School','active','{}');
		INSERT INTO school_memberships VALUES
			('00000000-0000-4000-8000-000000000104','`+school+`','`+supervisor+`','supervisor','active'),
			('00000000-0000-4000-8000-000000000105','`+school+`','`+director+`','school_admin','active')`)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, nil)

	contexts, err := repo.SchoolContexts(ctx, supervisor)
	if err != nil {
		t.Fatal(err)
	}
	if len(contexts) != 0 {
		t.Fatalf("supervisor without scope must see no school context, got %+v", contexts)
	}

	if _, err := db.Exec(ctx, `INSERT INTO school_supervisor_scopes VALUES ('`+school+`','`+supervisor+`','school',NULL,'active')`); err != nil {
		t.Fatal(err)
	}
	contexts, err = repo.SchoolContexts(ctx, supervisor)
	if err != nil {
		t.Fatal(err)
	}
	if len(contexts) != 1 || contexts[0].Role != "supervisor" {
		t.Fatalf("scoped supervisor must see the school context, got %+v", contexts)
	}

	contexts, err = repo.SchoolContexts(ctx, director)
	if err != nil {
		t.Fatal(err)
	}
	if len(contexts) != 1 || contexts[0].Role != "school_admin" {
		t.Fatalf("school_admin context must be unaffected, got %+v", contexts)
	}
}
