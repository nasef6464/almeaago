package postgres

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// Exercise the same set-based roster WHERE used for count and page: a learner
// may legitimately have two class memberships, but a class-bound teacher or
// supervisor cannot use that overlap to read an unassigned class's roster.
func TestSchoolRosterExplicitClassScopePostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(context.Background())
	schema := fmt.Sprintf("roster_class_scope_%d", time.Now().UnixNano())
	if _, err = conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer conn.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	exec := func(q string, args ...any) {
		t.Helper()
		if _, e := tx.Exec(ctx, q, args...); e != nil {
			t.Fatal(e)
		}
	}
	exec("SET LOCAL search_path TO " + schema)
	for _, ddl := range []string{
		"CREATE TABLE users(id uuid PRIMARY KEY,name text NOT NULL,email text,status text NOT NULL,created_at timestamptz NOT NULL DEFAULT now())",
		"CREATE TABLE schools(id uuid PRIMARY KEY,status text NOT NULL)",
		"CREATE TABLE school_memberships(school_id uuid NOT NULL,user_id uuid NOT NULL,role text NOT NULL,status text NOT NULL)",
		"CREATE TABLE classes(id uuid PRIMARY KEY,school_id uuid NOT NULL,status text NOT NULL)",
		"CREATE TABLE class_memberships(class_id uuid NOT NULL,user_id uuid NOT NULL,status text NOT NULL,joined_at timestamptz NOT NULL DEFAULT now())",
		"CREATE TABLE teaching_assignments(school_id uuid NOT NULL,class_id uuid NOT NULL,teacher_id uuid NOT NULL,status text NOT NULL)",
		"CREATE TABLE school_supervisor_scopes(school_id uuid NOT NULL,supervisor_user_id uuid NOT NULL,scope_type text NOT NULL,class_id uuid,status text NOT NULL)",
	} {
		exec(ddl)
	}
	id := func(n int) string { return fmt.Sprintf("ab000000-0000-4000-8000-%012d", n) }
	school, foreign, a, b, c := id(1), id(2), id(3), id(4), id(5)
	teacher, supervisor, schoolSupervisor, admin := id(10), id(11), id(12), id(13)
	overlap, aOnly, bOnly, foreignStudent := id(20), id(21), id(22), id(23)
	exec(`INSERT INTO schools VALUES($1,'active'),($2,'active')`, school, foreign)
	exec(`INSERT INTO classes VALUES($1,$4,'active'),($2,$4,'active'),($3,$5,'active')`, a, b, c, school, foreign)
	for _, u := range []string{teacher, supervisor, schoolSupervisor, admin, overlap, aOnly, bOnly, foreignStudent} {
		exec(`INSERT INTO users(id,name,email,status) VALUES($1,'اسم تجريبي',NULL,'active')`, u)
	}
	exec(`INSERT INTO school_memberships VALUES($1,$3,'teacher','active'),($1,$4,'supervisor','active'),($1,$5,'supervisor','active'),($1,$6,'student','active'),($1,$7,'student','active'),($1,$8,'student','active'),($2,$9,'student','active')`, school, foreign, teacher, supervisor, schoolSupervisor, overlap, aOnly, bOnly, foreignStudent)
	exec(`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1,$4,'active'),($2,$4,'active'),($1,$5,'active'),($2,$6,'active'),($3,$7,'active')`, a, b, c, overlap, aOnly, bOnly, foreignStudent)
	exec(`INSERT INTO teaching_assignments VALUES($1,$2,$3,'active')`, school, a, teacher)
	exec(`INSERT INTO school_supervisor_scopes VALUES($1,$2,'class',$4,'active'),($1,$3,'school',NULL,'active')`, school, supervisor, schoolSupervisor, a)
	check := func(actor string, role identity.Role, class string, want int) {
		t.Helper()
		studentRole := identity.RoleStudent
		active := true
		where, args := buildRosterWhere(org.AccessContext{ActorUserID: actor, ActorRoles: []identity.Role{role}}, school, org.RosterQuery{Role: &studentRole, Active: &active, ClassID: class})
		var got int
		if e := tx.QueryRow(ctx, "SELECT count(*)::int FROM users u "+where, args...).Scan(&got); e != nil {
			t.Fatal(e)
		}
		if got != want {
			t.Errorf("role=%s class=%s expected=%d got=%d", role, class, want, got)
		}
	}
	check(teacher, identity.RoleTeacher, a, 2)
	check(teacher, identity.RoleTeacher, b, 0)
	check(teacher, identity.RoleTeacher, c, 0)
	check(teacher, identity.RoleTeacher, "", 2)
	check(supervisor, identity.RoleSupervisor, a, 2)
	check(supervisor, identity.RoleSupervisor, b, 0)
	check(supervisor, identity.RoleSupervisor, c, 0)
	check(schoolSupervisor, identity.RoleSupervisor, b, 2)
	check(admin, identity.RoleAdmin, b, 2)
	exec(`UPDATE teaching_assignments SET status='revoked' WHERE teacher_id=$1`, teacher)
	check(teacher, identity.RoleTeacher, a, 0)
	exec(`UPDATE school_supervisor_scopes SET status='revoked' WHERE supervisor_user_id=$1`, supervisor)
	check(supervisor, identity.RoleSupervisor, a, 0)
	// Populate a large synthetic class in one SQL statement per relation. The
	// actual repository page/search (not just its WHERE fragment) must include
	// learners beyond the old 100-row client preview.
	exec(`UPDATE teaching_assignments SET status='active' WHERE teacher_id=$1`, teacher)
	exec(`INSERT INTO users(id,name,status) SELECT ('ab000000-0000-4000-8000-'||lpad((1000+n)::text,12,'0'))::uuid, 'طالب إضافي '||n::text, 'active' FROM generate_series(1,130) n`)
	exec(`INSERT INTO school_memberships SELECT $1::uuid,id,'student','active' FROM users WHERE name LIKE 'طالب إضافي %'`, school)
	exec(`INSERT INTO class_memberships(class_id,user_id,status) SELECT $1::uuid,id,'active' FROM users WHERE name LIKE 'طالب إضافي %'`, a)
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	repo := New(pool, nil)
	named, err := repo.SmartClassroomRosterWithNames(ctx, school, a)
	if err != nil || len(named) != 132 {
		t.Fatalf("full narrow classroom roster len=%d err=%v", len(named), err)
	}
	canonical, err := repo.SmartClassroomRoster(ctx, school, a)
	if err != nil || len(canonical) != len(named) {
		t.Fatalf("canonical ids len=%d err=%v", len(canonical), err)
	}
	foundName := false
	for i, row := range named {
		if row.StudentID != canonical[i] || row.Name == "" {
			t.Fatal("named projection diverged from canonical IDs")
		}
		if row.Name == "طالب إضافي 121" {
			foundName = true
		}
	}
	if !foundName {
		t.Fatal("student beyond first100 missing from canonical names")
	}
	if outside, err := repo.SmartClassroomRosterWithNames(ctx, foreign, a); err != nil || len(outside) != 0 {
		t.Fatalf("foreign school returned named roster: %d %v", len(outside), err)
	}
	if _, err = pool.Exec(ctx, `UPDATE users SET status='inactive' WHERE name='طالب إضافي 121'`); err != nil {
		t.Fatal(err)
	}
	remaining, err := repo.SmartClassroomRosterWithNames(ctx, school, a)
	if err != nil || len(remaining) != 131 {
		t.Fatalf("inactive learner still in roster: %d %v", len(remaining), err)
	}
	if _, err = pool.Exec(ctx, `UPDATE users SET status='active' WHERE name='طالب إضافي 121'`); err != nil {
		t.Fatal(err)
	}
	access := org.AccessContext{ActorUserID: teacher, ActorRoles: []identity.Role{identity.RoleTeacher}}
	studentRole := identity.RoleStudent
	active := true
	query := org.RosterQuery{Role: &studentRole, Active: &active, ClassID: a, Page: 1, Limit: 20}
	first, err := repo.Roster(ctx, access, school, query)
	if err != nil || first.Total != 132 || len(first.Members) != 20 {
		t.Fatalf("page 1 got total=%d rows=%d err=%v", first.Total, len(first.Members), err)
	}
	query.Page = 2
	second, err := repo.Roster(ctx, access, school, query)
	if err != nil || second.Total != 132 || len(second.Members) != 20 {
		t.Fatalf("page 2 got total=%d rows=%d err=%v", second.Total, len(second.Members), err)
	}
	for _, m := range first.Members {
		for _, n := range second.Members {
			if m.UserID == n.UserID {
				t.Fatal("duplicated student across pages")
			}
		}
	}
	query.Page = 1
	query.Search = "طالب إضافي 121"
	found, err := repo.Roster(ctx, access, school, query)
	if err != nil || found.Total != 1 || len(found.Members) != 1 || found.Members[0].Name != "طالب إضافي 121" {
		t.Fatalf("search beyond preview: %+v err=%v", found, err)
	}
	query.ClassID = b
	found, err = repo.Roster(ctx, access, school, query)
	if err != nil || found.Total != 0 || len(found.Members) != 0 {
		t.Fatalf("wrong class search returned students: %+v err=%v", found, err)
	}

}
