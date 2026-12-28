package postgres

import (
	"context"
	"net"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestLearningInterventionAuthorityPostgres(t *testing.T) {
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
	const school = "00000000-0000-4000-8000-000000000001"
	const actor = "00000000-0000-4000-8000-000000000002"
	const class = "00000000-0000-4000-8000-000000000003"
	const otherClass = "00000000-0000-4000-8000-000000000004"
	_, err = db.Exec(ctx, `CREATE TEMP TABLE schools(id uuid,status text); CREATE TEMP TABLE classes(id uuid,school_id uuid,status text); CREATE TEMP TABLE school_memberships(id uuid,school_id uuid,user_id uuid,role text,status text); CREATE TEMP TABLE school_membership_permissions(membership_id uuid,permission text); CREATE TEMP TABLE school_supervisor_scopes(school_id uuid,supervisor_user_id uuid,scope_type text,class_id uuid,status text); INSERT INTO schools VALUES ('`+school+`','active'); INSERT INTO classes VALUES ('`+class+`','`+school+`','active'),('`+otherClass+`','`+school+`','active'); INSERT INTO school_memberships VALUES ('00000000-0000-4000-8000-000000000005','`+school+`','`+actor+`','supervisor','active'); INSERT INTO school_supervisor_scopes VALUES ('`+school+`','`+actor+`','class','`+class+`','active')`)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, nil)
	check := func(name, classID string, want bool) {
		t.Run(name, func(t *testing.T) {
			manage, e := repo.CanManageLearningIntervention(ctx, actor, school, classID)
			if e != nil {
				t.Fatal(e)
			}
			view, e := repo.CanViewLearningInterventions(ctx, actor, school, classID)
			if e != nil {
				t.Fatal(e)
			}
			if manage != want || view != want {
				t.Errorf("manage=%v view=%v want=%v", manage, view, want)
			}
		})
	}
	check("active_membership_and_scope", class, true)
	check("outside_class", otherClass, false)
	check("class_scope_without_class", "", false)
	if _, err = db.Exec(ctx, `UPDATE school_memberships SET status='revoked'`); err != nil {
		t.Fatal(err)
	}
	check("revoked_membership_with_stale_active_scope", class, false)
	if _, err = db.Exec(ctx, `UPDATE school_memberships SET status='active'; UPDATE classes SET status='archived' WHERE id='`+class+`'`); err != nil {
		t.Fatal(err)
	}
	check("archived_class_with_stale_active_scope", class, false)
	if _, err = db.Exec(ctx, `UPDATE classes SET status='active'; UPDATE school_supervisor_scopes SET status='revoked'`); err != nil {
		t.Fatal(err)
	}
	check("revoked_delegation", class, false)
	if _, err = db.Exec(ctx, `UPDATE school_supervisor_scopes SET status='active',scope_type='school',class_id=NULL`); err != nil {
		t.Fatal(err)
	}
	check("active_school_wide_class", otherClass, true)
	check("active_school_wide_aggregate", "", true)
	const foreignSchool = "00000000-0000-4000-8000-000000000006"
	const foreignClass = "00000000-0000-4000-8000-000000000007"
	if _, err = db.Exec(ctx, `INSERT INTO schools VALUES ('`+foreignSchool+`','active'); INSERT INTO classes VALUES ('`+foreignClass+`','`+foreignSchool+`','active')`); err != nil {
		t.Fatal(err)
	}
	check("school_wide_foreign_class", foreignClass, false)
	if _, err = db.Exec(ctx, `UPDATE schools SET status='suspended' WHERE id='`+school+`'`); err != nil {
		t.Fatal(err)
	}
	check("suspended_school", class, false)
	if _, err = db.Exec(ctx, `UPDATE schools SET status='active'; UPDATE school_memberships SET role='teacher'`); err != nil {
		t.Fatal(err)
	}
	check("wrong_membership_role", class, false)
	if _, err = db.Exec(ctx, `UPDATE school_memberships SET role='supervisor'`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE classes SET status='archived' WHERE id='`+otherClass+`'`); err != nil {
		t.Fatal(err)
	}
	check("school_wide_archived_class", otherClass, false)
	if _, err = db.Exec(ctx, `DELETE FROM school_memberships`); err != nil {
		t.Fatal(err)
	}
	check("missing_membership_with_scope", class, false)
	if _, err = db.Exec(ctx, `INSERT INTO school_memberships VALUES ('00000000-0000-4000-8000-000000000005','`+school+`','`+actor+`','school_admin','active'); INSERT INTO school_membership_permissions VALUES ('00000000-0000-4000-8000-000000000005','SCHOOL_INTERVENTIONS_MANAGE')`); err != nil {
		t.Fatal(err)
	}
	check("director_permission_unchanged", class, true)
	if _, err = db.Exec(ctx, `UPDATE school_memberships SET status='revoked'`); err != nil {
		t.Fatal(err)
	}
	check("revoked_director", class, false)
}
