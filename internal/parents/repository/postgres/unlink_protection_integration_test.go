package postgres

import (
	"context"
	"crypto/rand"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func unlinkTestUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

// Unlink protection: revocation stamps who/when and an undo deadline, writes
// an audit row in the same transaction, appears in recently-unlinked, and
// undo inside the window restores the link exactly with its own audit row.
// An expired window cannot be undone.
func TestParentUnlinkProtectionPostgresIntegration(t *testing.T) {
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
	parentID, studentID, relID := unlinkTestUUID(), unlinkTestUUID(), unlinkTestUUID()
	stamp := time.Now().UnixNano()
	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM audit_logs WHERE resource_id=$1`, relID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM parent_student_relationships WHERE id=$1::uuid`, relID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM users WHERE id=ANY($1::uuid[])`, []string{parentID, studentID})
	})
	for _, u := range []struct{ id, name, email string }{
		{parentID, "ولي أمر تجريبي", fmt.Sprintf("unlink-parent-%d@example.invalid", stamp)},
		{studentID, "ابن تجريبي", fmt.Sprintf("unlink-child-%d@example.invalid", stamp)},
	} {
		if _, err = pool.Exec(ctx, `INSERT INTO users(id,name,email,status) VALUES($1::uuid,$2,$3,'active')`, u.id, u.name, u.email); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = pool.Exec(ctx, `INSERT INTO parent_student_relationships(id,parent_user_id,student_user_id,status,source) VALUES($1::uuid,$2::uuid,$3::uuid,'active','admin')`, relID, parentID, studentID); err != nil {
		t.Fatal(err)
	}

	undoUntil := time.Now().UTC().Add(7 * 24 * time.Hour)
	unlinkedAt, err := repo.RevokeStudentLink(ctx, parentID, studentID, undoUntil)
	if err != nil || unlinkedAt.IsZero() {
		t.Fatalf("revoke: at=%v err=%v", unlinkedAt, err)
	}
	var status, revokedBy string
	var auditCount int
	if err = pool.QueryRow(ctx, `SELECT status, COALESCE(revoked_by_user_id::text,'') FROM parent_student_relationships WHERE id=$1::uuid`, relID).Scan(&status, &revokedBy); err != nil {
		t.Fatal(err)
	}
	if status != "revoked" || revokedBy != parentID {
		t.Fatalf("expected revoked by parent, got status=%s by=%s", status, revokedBy)
	}
	if err = pool.QueryRow(ctx, `SELECT count(*) FROM audit_logs WHERE resource_id=$1 AND action='parent.student_unlinked' AND actor_user_id=$2::uuid`, relID, parentID).Scan(&auditCount); err != nil || auditCount != 1 {
		t.Fatalf("expected 1 unlink audit row by parent, got %d err=%v", auditCount, err)
	}
	recent, err := repo.RecentlyUnlinkedStudents(ctx, parentID)
	if err != nil || len(recent) != 1 || recent[0].StudentID != studentID || recent[0].Name != "ابن تجريبي" {
		t.Fatalf("recently unlinked = %+v err=%v", recent, err)
	}
	if err = repo.RestoreStudentLink(ctx, parentID, studentID); err != nil {
		t.Fatalf("restore inside window: %v", err)
	}
	if err = pool.QueryRow(ctx, `SELECT status FROM parent_student_relationships WHERE id=$1::uuid`, relID).Scan(&status); err != nil || status != "active" {
		t.Fatalf("expected active after undo, got %s err=%v", status, err)
	}
	if err = pool.QueryRow(ctx, `SELECT count(*) FROM audit_logs WHERE resource_id=$1 AND action='parent.student_link_restored' AND actor_user_id=$2::uuid`, relID, parentID).Scan(&auditCount); err != nil || auditCount != 1 {
		t.Fatalf("expected 1 restore audit row, got %d err=%v", auditCount, err)
	}
	// Expired window: revoke again with a past deadline, undo must fail.
	if _, err = repo.RevokeStudentLink(ctx, parentID, studentID, time.Now().UTC().Add(-time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err = repo.RestoreStudentLink(ctx, parentID, studentID); err == nil {
		t.Fatal("expected expired undo window to be rejected")
	}
	recent, err = repo.RecentlyUnlinkedStudents(ctx, parentID)
	if err != nil || len(recent) != 0 {
		t.Fatalf("expired unlink must not list as undoable, got %+v err=%v", recent, err)
	}
}

// Instinct review 2026-12-14: undoing an unlink must respect the school's
// current authority. A school-scoped link cannot be restored while the
// student is no longer an active member of that school, or while the
// school itself is not active; it is not offered as undoable either.
// Restoring works again once the school membership is active again.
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
		_, _ = pool.Exec(cleanCtx, `DELETE FROM users WHERE id=ANY($1::uuid[])`, []string{parentID, studentID})
	})
	stmts := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id,name,email,status) VALUES($1::uuid,'ولي أمر مدرسة',$3,'active'),($2::uuid,'ابن مدرسة',$4,'active')`,
			[]any{parentID, studentID, fmt.Sprintf("unlink-school-parent-%d@example.invalid", stamp), fmt.Sprintf("unlink-school-child-%d@example.invalid", stamp)}},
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
	// The school removes the student after the unlink: restore must fail
	// and the link must not be offered as undoable.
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
	// Membership active again but school suspended: still blocked.
	if _, err = pool.Exec(ctx, `UPDATE school_memberships SET status='active' WHERE school_id=$1::uuid AND user_id=$2::uuid`, schoolID, studentID); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `UPDATE schools SET status='suspended' WHERE id=$1::uuid`, schoolID); err != nil {
		t.Fatal(err)
	}
	if err = repo.RestoreStudentLink(ctx, parentID, studentID); err == nil {
		t.Fatal("restore must be blocked while the school is not active")
	}
	// School active again: restore succeeds exactly as before.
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
