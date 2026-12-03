package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestInterventionSupervisorMembershipPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable migrated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	config.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	for _, table := range []string{"schools", "school_memberships", "school_membership_permissions", "school_supervisor_scopes"} {
		exec("CREATE TEMP TABLE " + table + " AS SELECT * FROM public." + table + " WITH NO DATA")
	}
	const actor = "30000000-0000-4000-8000-000000000001"
	const school = "30000000-0000-4000-8000-000000000002"
	const class = "30000000-0000-4000-8000-000000000003"
	const otherClass = "30000000-0000-4000-8000-000000000004"
	exec("INSERT INTO schools (id,status) VALUES ($1,'active')", school)
	exec("INSERT INTO school_supervisor_scopes (school_id,supervisor_user_id,scope_type,class_id,status) VALUES ($1,$2,'class',$3,'active')", school, actor, class)

	repo := New(db, nil)
	assertAccess := func(want bool, classID string) {
		t.Helper()
		view, err := repo.CanViewLearningInterventions(ctx, actor, school, classID)
		if err != nil || view != want {
			t.Fatalf("view permission = %v, want %v, err = %v", view, want, err)
		}
		manage, err := repo.CanManageLearningIntervention(ctx, actor, school, classID)
		if err != nil || manage != want {
			t.Fatalf("manage permission = %v, want %v, err = %v", manage, want, err)
		}
	}
	assertAccess(false, class)
	exec("INSERT INTO school_memberships (school_id,user_id,role,status) VALUES ($1,$2,'supervisor','active')", school, actor)
	assertAccess(true, class)
	assertAccess(false, otherClass)
	exec("UPDATE school_memberships SET status='revoked'")
	assertAccess(false, class)
}
