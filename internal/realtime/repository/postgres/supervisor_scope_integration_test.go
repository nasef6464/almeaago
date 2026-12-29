package postgres

import (
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"net"
	"os"
	"testing"
	"time"
)

func TestSupervisorRealtimeListsRequireCurrentDelegationAndContractPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable loopback PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() {
		t.Fatal("disposable loopback PostgreSQL required")
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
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
	for _, table := range []string{"schools", "classes", "school_memberships", "school_supervisor_scopes", "school_contracts", "school_contract_modules", "school_membership_permissions", "teaching_assignments", "classroom_sessions", "classroom_questions", "classroom_remedial_schedules"} {
		exec("CREATE TEMP TABLE " + table + " (LIKE public." + table + " INCLUDING DEFAULTS)")
	}
	const school = "a5000000-0000-4000-8000-000000000001"
	const actor = "a5000000-0000-4000-8000-000000000002"
	const classA = "a5000000-0000-4000-8000-000000000003"
	const classB = "a5000000-0000-4000-8000-000000000004"
	const subject = "a5000000-0000-4000-8000-000000000005"
	const contract = "a5000000-0000-4000-8000-000000000006"
	const teacher = "a5000000-0000-4000-8000-000000000007"
	const director = "a5000000-0000-4000-8000-000000000008"
	const directorMembership = "a5000000-0000-4000-8000-000000000009"
	exec(`INSERT INTO schools(id,code,name,status) VALUES($1,'SCOPE','School','active')`, school)
	exec(`INSERT INTO classes(id,school_id,code,name,status) VALUES($1,$3,'A','Class A','active'),($2,$3,'B','Class B','active')`, classA, classB, school)
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$2,'supervisor','active')`, school, actor)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1,$2,'class',$3,'active')`, school, actor, classA)
	exec(`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1,$2,$3,'school_admin','active')`, directorMembership, school, director)
	exec(`INSERT INTO school_membership_permissions(membership_id,permission) VALUES($1,'SCHOOL_SMART_CLASSROOM_VIEW')`, directorMembership)
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$2,'teacher','active')`, school, teacher)
	exec(`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status) VALUES($1,$2,$3,$4,'active')`, school, teacher, classA, subject)
	exec(`INSERT INTO school_contracts(id,school_id,status) VALUES($1,$2,'active')`, contract, school)
	exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SMART_CLASSROOM',true)`, contract)
	for _, class := range []string{classA, classB} {
		exec(`INSERT INTO classroom_sessions(school_id,class_id,teacher_id,subject_id,pin_hash,pin_expires_at,created_by) VALUES($1,$2,$3,$4,repeat('a',64),now()+interval '1 hour',$3)`, school, class, teacher, subject)
		exec(`INSERT INTO classroom_remedial_schedules(school_id,class_id,teacher_id,subject_id,title,scheduled_at) VALUES($1,$2,$3,$4,'Remedial slot',now()+interval '1 hour')`, school, class, teacher, subject)
	}
	repo := New(db, nil)
	check := func(name string, want int) {
		t.Helper()
		for _, filter := range []string{"", school} {
			sessions, e := repo.ListSupervisorSessions(ctx, actor, filter, 50)
			if e != nil || len(sessions) != want {
				t.Errorf("%s sessions %q=%d want %d err=%v", name, filter, len(sessions), want, e)
			}
			if len(sessions) == 1 && sessions[0].ClassID != classA {
				t.Errorf("%s leaked other class session", name)
			}
			remedials, e := repo.ListSupervisorRemedialSchedules(ctx, actor, filter, "", 50)
			if e != nil || len(remedials) != want {
				t.Errorf("%s remedials %q=%d want %d err=%v", name, filter, len(remedials), want, e)
			}
			if len(remedials) == 1 && remedials[0].ClassID != classA {
				t.Errorf("%s leaked other class schedule", name)
			}
		}
	}
	check("active class grant", 1)
	checkStaff := func(name string, wantTeacher, wantDirector int) {
		t.Helper()
		ts, err := repo.ListTeacherSessions(ctx, teacher, "", 50)
		if err != nil || len(ts) != wantTeacher {
			t.Errorf("%s teacher sessions=%d want %d err=%v", name, len(ts), wantTeacher, err)
		}
		tr, err := repo.ListTeacherRemedialSchedules(ctx, teacher, "", "", 50)
		if err != nil || len(tr) != wantTeacher {
			t.Errorf("%s teacher remedials=%d want %d err=%v", name, len(tr), wantTeacher, err)
		}
		ds, err := repo.ListSchoolAdminSessions(ctx, director, "", 50)
		if err != nil || len(ds) != wantDirector {
			t.Errorf("%s director sessions=%d want %d err=%v", name, len(ds), wantDirector, err)
		}
		dr, err := repo.ListSchoolAdminRemedialSchedules(ctx, director, "", "", 50)
		if err != nil || len(dr) != wantDirector {
			t.Errorf("%s director remedials=%d want %d err=%v", name, len(dr), wantDirector, err)
		}
	}
	checkStaff("current teacher assignment and director permission", 1, 2)
	exec(`UPDATE school_memberships SET status='revoked'`)
	check("revoked membership with stale scope", 0)
	checkStaff("revoked memberships", 0, 0)
	exec(`UPDATE school_memberships SET status='active'; UPDATE school_contract_modules SET enabled=false`)
	check("disabled contract module", 0)
	checkStaff("disabled contract module", 0, 0)
	exec(`UPDATE school_contract_modules SET enabled=true; UPDATE classes SET status='archived' WHERE code='A'`)
	check("archived class with stale scope", 0)
	checkStaff("archived class", 0, 1)
}
