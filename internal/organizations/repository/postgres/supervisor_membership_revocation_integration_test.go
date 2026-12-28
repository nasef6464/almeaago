package postgres

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5/pgxpool"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"net"
	"os"
	"testing"
	"time"
)

func TestSupervisorSchoolMembershipRevocationPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated local DATABASE_URL required")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() {
		t.Fatal("isolated loopback required")
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	const school = "07000000-0000-4000-8000-000000000001"
	const otherSchool = "07000000-0000-4000-8000-000000000002"
	const actor = "07000000-0000-4000-8000-000000000003"
	const student = "07000000-0000-4000-8000-000000000004"
	const class = "07000000-0000-4000-8000-000000000005"
	const otherStudent = "07000000-0000-4000-8000-000000000006"
	const otherClass = "07000000-0000-4000-8000-000000000007"
	exec := func(q string, args ...any) {
		t.Helper()
		if _, e := db.Exec(ctx, q, args...); e != nil {
			t.Fatal(e)
		}
	}
	for _, table := range []string{"schools", "users", "classes", "school_memberships", "school_supervisor_scopes", "class_memberships", "teaching_assignments"} {
		exec("CREATE TEMP TABLE " + table + " (LIKE public." + table + " INCLUDING DEFAULTS)")
	}
	exec(`INSERT INTO schools(id,code,name,status) VALUES ($1,'PROBE-A','School A','active'),($2,'PROBE-B','School B','active')`, school, otherSchool)
	exec(`INSERT INTO users(id,email,name,password_hash,status) VALUES ($1,'audit-super@example.invalid','Supervisor','test-only','active'),($2,'audit-stu-a@example.invalid','Synthetic Student A','test-only','active'),($3,'audit-stu-b@example.invalid','Synthetic Student B','test-only','active')`, actor, student, otherStudent)
	exec(`INSERT INTO classes(id,school_id,code,name,status) VALUES ($1,$2,'PROBE-C','Class A','active'),($3,$4,'PROBE-D','Class B','active')`, class, school, otherClass, otherSchool)
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES ($1,$2,'supervisor','active'),($1,$3,'student','active'),($4,$5,'student','active')`, school, actor, student, otherSchool, otherStudent)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES ($1,$2,'school',NULL,'active')`, school, actor)
	exec(`INSERT INTO class_memberships(class_id,user_id,status) VALUES ($1,$2,'active'),($3,$4,'active')`, class, student, otherClass, otherStudent)
	repo := New(db, nil)
	svc := orgapp.NewService(repo)
	user := identity.User{ID: actor, Roles: []identity.Role{identity.RoleSupervisor}}
	access := org.AccessContext{ActorUserID: actor, ActorRoles: user.Roles}
	role := identity.RoleStudent
	roster := func(schoolID string) (org.RosterPage, error) {
		return svc.Roster(ctx, user, schoolID, org.RosterQuery{Role: &role, Page: 1, Limit: 20})
	}
	p, e := roster(school)
	if e != nil || p.Total != 1 || p.Members[0].UserID != student {
		t.Fatalf("active baseline: total=%d err=%v", p.Total, e)
	}
	if p, e := svc.ListSchools(ctx, user, org.SchoolListQuery{Page: 1, Limit: 20}); e != nil || p.Total != 1 || p.Schools[0].ID != school {
		t.Fatalf("active school list total=%d err=%v", p.Total, e)
	}
	if p, e := svc.ListClasses(ctx, user, school, org.ClassListQuery{Page: 1, Limit: 20}); e != nil || p.Total != 1 || p.Classes[0].ID != class {
		t.Fatalf("active classes total=%d err=%v", p.Total, e)
	}
	if v, e := repo.CanManageSchool(ctx, actor, school); e != nil || !v {
		t.Fatalf("active manage=%v err=%v", v, e)
	}
	if _, e = roster(otherSchool); !errors.Is(e, orgapp.ErrForbidden) {
		t.Fatalf("cross school baseline: %v", e)
	}
	if v, e := repo.CanStaffViewSmartClassroom(ctx, actor, school, class); e != nil || !v {
		t.Fatalf("baseline smart classroom: %v %v", v, e)
	}
	exec(`UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2`, school, actor)
	t.Run("smart_classroom_denied_after_revocation", func(t *testing.T) {
		v, e := repo.CanStaffViewSmartClassroom(ctx, actor, school, class)
		if e != nil || v {
			t.Errorf("revoked classroom=%v err=%v", v, e)
		}
	})

	t.Run("roster_denied_after_revocation", func(t *testing.T) {
		p, e := roster(school)
		if !errors.Is(e, orgapp.ErrForbidden) {
			t.Errorf("revoked roster total=%d err=%v want forbidden", p.Total, e)
		}
	})
	t.Run("school_list_empty_after_revocation", func(t *testing.T) {
		p, e := svc.ListSchools(ctx, user, org.SchoolListQuery{Page: 1, Limit: 20})
		if e != nil || p.Total != 0 || len(p.Schools) != 0 {
			t.Errorf("revoked school list total=%d err=%v", p.Total, e)
		}
	})
	t.Run("class_list_denied_after_revocation", func(t *testing.T) {
		p, e := svc.ListClasses(ctx, user, school, org.ClassListQuery{Page: 1, Limit: 20})
		if !errors.Is(e, orgapp.ErrForbidden) {
			t.Errorf("revoked class list total=%d err=%v", p.Total, e)
		}
	})
	t.Run("direct_roster_hides_rows_after_revocation", func(t *testing.T) {
		p, e := repo.Roster(ctx, access, school, org.RosterQuery{Role: &role, Page: 1, Limit: 20})
		if e != nil || p.Total != 0 {
			t.Errorf("revoked direct roster total=%d err=%v", p.Total, e)
		}
	})
	t.Run("direct_class_list_hides_rows_after_revocation", func(t *testing.T) {
		p, e := repo.ListClasses(ctx, access, school, org.ClassListQuery{Page: 1, Limit: 20})
		if e != nil || p.Total != 0 {
			t.Errorf("revoked direct class total=%d err=%v", p.Total, e)
		}
	})
	t.Run("school_access_denied_after_revocation", func(t *testing.T) {
		v, e := repo.CanAccessSchool(ctx, access, school)
		if e != nil || v {
			t.Errorf("revoked access=%v err=%v", v, e)
		}
	})
	t.Run("management_denied_after_revocation", func(t *testing.T) {
		v, e := repo.CanManageSchool(ctx, actor, school)
		if e != nil || v {
			t.Errorf("revoked manage=%v err=%v", v, e)
		}
	})
	// Revocation must not affect other active memberships; include both school-wide and class grants.
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES ($1,$2,'supervisor','active')`, otherSchool, actor)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES ($1,$2,'class',$3,'active')`, otherSchool, actor, otherClass)
	if p, e := roster(otherSchool); e != nil || p.Total != 1 || p.Members[0].UserID != otherStudent {
		t.Fatalf("active other school baseline: total=%d err=%v", p.Total, e)
	}
	if v, e := repo.CanManageSchool(ctx, actor, otherSchool); e != nil || v {
		t.Fatalf("class only cannot manage school: %v err=%v", v, e)
	}
	if p, e := svc.ListSchools(ctx, user, org.SchoolListQuery{Page: 1, Limit: 20}); e != nil || p.Total != 1 || p.Schools[0].ID != otherSchool {
		t.Errorf("other school only total=%d err=%v", p.Total, e)
	}
	exec(`UPDATE school_memberships SET status='suspended' WHERE school_id=$1 AND user_id=$2`, school, actor)
	if _, e := roster(school); !errors.Is(e, orgapp.ErrForbidden) {
		t.Errorf("suspended membership err=%v", e)
	}
	exec(`DELETE FROM school_memberships WHERE school_id=$1 AND user_id=$2`, school, actor)
	if _, e := roster(school); !errors.Is(e, orgapp.ErrForbidden) {
		t.Errorf("missing membership err=%v", e)
	}
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES ($1,$2,'supervisor','active')`, school, actor)
	if p, e := roster(school); e != nil || p.Total != 1 || p.Members[0].UserID != student {
		t.Errorf("restored membership total=%d err=%v", p.Total, e)
	}
}
