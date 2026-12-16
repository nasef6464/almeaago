package postgres

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestParentRestoreRespectsCurrentSchoolMembershipPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	repo := NewRepository(pool)
	parentID, studentID := unlinkTestUUID(), unlinkTestUUID()
	schoolID, relID := unlinkTestUUID(), unlinkTestUUID()
	stamp := time.Now().UnixNano()
	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM audit_logs WHERE resource_id=$1`, relID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM parent_student_relationships WHERE id=$1::uuid`, relID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_memberships WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM schools WHERE id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM user_roles WHERE user_id=$1::uuid OR user_id=$2::uuid`, parentID, studentID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM users WHERE id=$1::uuid OR id=$2::uuid`, parentID, studentID)
	})
	stmts := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id,name,email,password_hash,status) VALUES($1::uuid,'ولي أمر مدرسة',$3,'not-a-login','active'),($2::uuid,'ابن مدرسة',$4,'not-a-login','active')`,
			[]any{parentID, studentID, fmt.Sprintf("unlink-school-parent-%d@example.invalid", stamp), fmt.Sprintf("unlink-school-child-%d@example.invalid", stamp)}},
		{`INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'parent'),($2::uuid,'student')`, []any{parentID, studentID}},
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة تراجع','active')`,
			[]any{schoolID, fmt.Sprintf("UNDO-%d", stamp)}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active')`,
			[]any{schoolID, studentID}},
		{`INSERT INTO parent_student_relationships(id,parent_user_id,student_user_id,school_id,status,source) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,'active','admin')`,
			[]any{relID, parentID, studentID, schoolID}},
	}
	for _, s := range stmts {
		if _, err = pool.Exec(ctx, s.sql, s.args...); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = repo.RevokeStudentLink(ctx, parentID, studentID, time.Now().UTC().Add(7*24*time.Hour)); err != nil {
		t.Fatalf("revoke: %v", err)
	}
	if _, err = pool.Exec(ctx, `UPDATE school_memberships SET status='revoked' WHERE school_id=$1::uuid AND user_id=$2::uuid`, schoolID, studentID); err != nil {
		t.Fatal(err)
	}
	if err = repo.RestoreStudentLink(ctx, parentID, studentID); err == nil {
		t.Fatal("restore must respect current school membership")
	}
	recent, err := repo.RecentlyUnlinkedStudents(ctx, parentID)
	if err != nil || len(recent) != 0 {
		t.Fatalf("non-restorable link must not list as undoable, got %+v err=%v", recent, err)
	}
	if _, err = pool.Exec(ctx, `UPDATE school_memberships SET status='active' WHERE school_id=$1::uuid AND user_id=$2::uuid`, schoolID, studentID); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `UPDATE schools SET status='suspended' WHERE id=$1::uuid`, schoolID); err != nil {
		t.Fatal(err)
	}
	if err = repo.RestoreStudentLink(ctx, parentID, studentID); err == nil {
		t.Fatal("restore must be blocked while the school is not active")
	}
	if _, err = pool.Exec(ctx, `UPDATE schools SET status='active' WHERE id=$1::uuid`, schoolID); err != nil {
		t.Fatal(err)
	}
	if err = repo.RestoreStudentLink(ctx, parentID, studentID); err != nil {
		t.Fatalf("restore with active school membership: %v", err)
	}
	var status string
	if err = pool.QueryRow(ctx, `SELECT status FROM parent_student_relationships WHERE id=$1::uuid`, relID).Scan(&status); err != nil || status != "active" {
		t.Fatalf("expected active after restore, got %s err=%v", status, err)
	}
}
