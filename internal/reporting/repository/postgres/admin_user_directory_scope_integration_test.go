package postgres

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

// D2 integration: teacher sees only students of assigned classes and a
// supervisor only students inside the active scope; staff and parents of
// the same school never appear. Runs on TEMP tables copied from the real
// schema; skipped without DATABASE_URL (Database CI provides it).
func TestAdminUserDirectoryScopePostgres(t *testing.T) {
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
		"users", "user_roles", "schools", "classes", "school_memberships",
		"class_memberships", "teaching_assignments", "school_supervisor_scopes",
		"parent_student_relationships", "content_trainer_path_scopes",
		"content_trainer_subject_scopes", "subjects", "paths",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatalf("temp table %s: %v", table, err)
		}
	}

	const (
		school   = "10000000-0000-4000-8000-000000000001"
		classA   = "10000000-0000-4000-8000-000000000002"
		classB   = "10000000-0000-4000-8000-000000000003"
		path     = "10000000-0000-4000-8000-000000000004"
		subject  = "10000000-0000-4000-8000-000000000005"
		teacher  = "20000000-0000-4000-8000-000000000001"
		superv   = "20000000-0000-4000-8000-000000000002"
		studentA = "20000000-0000-4000-8000-000000000003"
		studentB = "20000000-0000-4000-8000-000000000004"
		director = "20000000-0000-4000-8000-000000000005"
		parent   = "20000000-0000-4000-8000-000000000006"
	)
	seed := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO schools(id,code,name,status) VALUES($1,'D2-SCHOOL','مدرسة','active')`, []any{school}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1,$3,'D2-A','أ','active'),($2,$3,'D2-B','ب','active')`, []any{classA, classB, school}},
		{`INSERT INTO paths(id,code,name,status) VALUES($1,'D2-PATH','مسار','active')`, []any{path}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1,$2,'D2-SUBJ','مادة','active')`, []any{subject, path}},
		{`INSERT INTO users(id,email,name,phone,status) VALUES
			($1,'teacher@x.test','معلم','+966500000001','active'),
			($2,'supervisor@x.test','مشرف','+966500000002','active'),
			($3,'a@x.test','طالب أ','+966500000003','active'),
			($4,'b@x.test','طالب ب','+966500000004','active'),
			($5,'director@x.test','مدير','+966500000005','active'),
			($6,'parent@x.test','ولي','+966500000006','active')`,
			[]any{teacher, superv, studentA, studentB, director, parent}},
		{`INSERT INTO user_roles(user_id,role) VALUES
			($1,'teacher'),($2,'supervisor'),($3,'student'),($4,'student'),
			($5,'school_admin'),($6,'parent')`,
			[]any{teacher, superv, studentA, studentB, director, parent}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES
			($1,$2,'teacher','active'),($1,$3,'supervisor','active'),
			($1,$4,'student','active'),($1,$5,'student','active'),
			($1,$6,'school_admin','active'),($1,$7,'parent','active')`,
			[]any{school, teacher, superv, studentA, studentB, director, parent}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES
			($1,$3,'active'),($2,$4,'active')`, []any{classA, classB, studentA, studentB}},
		{`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status)
			VALUES($1,$2,$3,$4,'active')`, []any{school, teacher, classA, subject}},
		{`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status)
			VALUES($1,$2,'class',$3,'active')`, []any{school, superv, classB}},
		{`INSERT INTO parent_student_relationships(parent_user_id,student_user_id,school_id,status)
			VALUES($1,$2,$3,'active')`, []any{parent, studentA, school}},
	}
	for _, stmt := range seed {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatalf("seed %q: %v", stmt.sql, err)
		}
	}

	directory := NewAdminUserDirectory(db)
	cases := []struct {
		name  string
		actor string
		roles []domain.Role
		want  map[string]bool
	}{
		{"teacher", teacher, []domain.Role{domain.RoleTeacher},
			map[string]bool{teacher: true, studentA: true}},
		{"supervisor", superv, []domain.Role{domain.RoleSupervisor},
			map[string]bool{superv: true, studentB: true}},
	}
	for _, tc := range cases {
		page, err := directory.AdminListUsers(ctx, domain.AdminUserQuery{
			ActorUserID: tc.actor, ActorRoles: tc.roles, Page: 1, Limit: 100,
		})
		if err != nil {
			t.Fatalf("%s: %v", tc.name, err)
		}
		if page.Total != len(tc.want) || len(page.Users) != len(tc.want) {
			t.Fatalf("%s: expected %d rows, got total=%d rows=%d", tc.name, len(tc.want), page.Total, len(page.Users))
		}
		for _, record := range page.Users {
			if !tc.want[record.User.ID] {
				t.Fatalf("%s: user %s outside scope leaked", tc.name, record.User.ID)
			}
		}
	}
}
