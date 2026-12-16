package postgres

import (
	"context"
	"crypto/rand"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	orgdomain "github.com/nasef6464/almeaago/internal/organizations/domain"
	parentsrepo "github.com/nasef6464/almeaago/internal/parents/repository/postgres"
)

func parentUndoTestUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

// Admin re-link must supersede a pending parent unlink: the old revoked row's
// undo window is cleared, the new active link is the only link, and a later
// parent unlink/undo restores exactly one row even though two revoked rows
// for the same pair/school now exist.
func TestParentUndoRespectsAdminRelinkPostgresIntegration(t *testing.T) {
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

	parentID, studentID := parentUndoTestUUID(), parentUndoTestUUID()
	stamp := time.Now().UnixNano()
	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM audit_logs WHERE actor_user_id=$1::uuid`, parentID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM parent_student_relationships WHERE parent_user_id=$1::uuid OR student_user_id=$2::uuid`, parentID, studentID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM user_roles WHERE user_id=$1::uuid OR user_id=$2::uuid`, parentID, studentID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM users WHERE id=$1::uuid OR id=$2::uuid`, parentID, studentID)
	})
	for _, u := range []struct{ id, email, name, role string }{
		{parentID, fmt.Sprintf("undo-parent-%d@example.invalid", stamp), "ولي أمر اختبار التراجع", "parent"},
		{studentID, fmt.Sprintf("undo-child-%d@example.invalid", stamp), "ابن اختبار التراجع", "student"},
	} {
		if _, err = pool.Exec(ctx, `INSERT INTO users(id,name,email,password_hash,status) VALUES($1::uuid,$2,$3,'not-a-login','active')`, u.id, u.name, u.email); err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, `INSERT INTO user_roles(user_id,role) VALUES($1::uuid,$2)`, u.id, u.role); err != nil {
			t.Fatal(err)
		}
	}

	writer := NewAdminScopeWriter()
	parentRepo := parentsrepo.NewRepository(pool)
	relink := func() {
		t.Helper()
		tx, beginErr := pool.Begin(ctx)
		if beginErr != nil {
			t.Fatal(beginErr)
		}
		defer tx.Rollback(ctx)
		school := ""
		linked := []string{studentID}
		if syncErr := writer.SyncTx(ctx, tx, orgdomain.AdminAccountScopeCommand{
			UserID: parentID, Role: identity.RoleParent, SchoolID: &school, LinkedStudentIDs: &linked,
		}); syncErr != nil {
			t.Fatalf("admin relink: %v", syncErr)
		}
		if commitErr := tx.Commit(ctx); commitErr != nil {
			t.Fatal(commitErr)
		}
	}
	count := func(query string, args ...any) int {
		t.Helper()
		var n int
		if scanErr := pool.QueryRow(ctx, query, args...).Scan(&n); scanErr != nil {
			t.Fatal(scanErr)
		}
		return n
	}

	relink()
	if got := count(`SELECT count(*) FROM parent_student_relationships WHERE parent_user_id=$1::uuid AND student_user_id=$2::uuid AND status='active'`, parentID, studentID); got != 1 {
		t.Fatalf("expected one active link after admin relink, got %d", got)
	}
	undoUntil := time.Now().UTC().Add(7 * 24 * time.Hour)
	if _, err = parentRepo.RevokeStudentLink(ctx, parentID, studentID, undoUntil); err != nil {
		t.Fatalf("parent revoke before admin relink: %v", err)
	}
	if recent, err := parentRepo.RecentlyUnlinkedStudents(ctx, parentID); err != nil || len(recent) != 1 {
		t.Fatalf("expected one undoable child before admin relink, got %+v err=%v", recent, err)
	}
	relink()
	if got := count(`SELECT count(*) FROM parent_student_relationships WHERE parent_user_id=$1::uuid AND student_user_id=$2::uuid AND status='revoked' AND undo_until IS NOT NULL AND undo_until > now()`, parentID, studentID); got != 0 {
		t.Fatalf("expected admin relink to clear pending undo rows, got %d", got)
	}
	if recent, err := parentRepo.RecentlyUnlinkedStudents(ctx, parentID); err != nil || len(recent) != 0 {
		t.Fatalf("admin relink must hide the old undo entry, got %+v err=%v", recent, err)
	}
	if err = parentRepo.RestoreStudentLink(ctx, parentID, studentID); err == nil {
		t.Fatal("expected undo after admin relink to be rejected")
	}
	if got := count(`SELECT count(*) FROM parent_student_relationships WHERE parent_user_id=$1::uuid AND student_user_id=$2::uuid AND status='active'`, parentID, studentID); got != 1 {
		t.Fatalf("expected admin active link to remain after rejected undo, got %d", got)
	}
	if _, err = parentRepo.RevokeStudentLink(ctx, parentID, studentID, time.Now().UTC().Add(7*24*time.Hour)); err != nil {
		t.Fatalf("parent revoke after admin relink: %v", err)
	}
	if got := count(`SELECT count(*) FROM parent_student_relationships WHERE parent_user_id=$1::uuid AND student_user_id=$2::uuid AND status='revoked' AND undo_until IS NOT NULL AND undo_until > now()`, parentID, studentID); got != 1 {
		t.Fatalf("expected one undoable revoked row after second unlink, got %d", got)
	}
	if err = parentRepo.RestoreStudentLink(ctx, parentID, studentID); err != nil {
		t.Fatalf("undo should select one latest row without unique conflict: %v", err)
	}
	if got := count(`SELECT count(*) FROM parent_student_relationships WHERE parent_user_id=$1::uuid AND student_user_id=$2::uuid AND status='active'`, parentID, studentID); got != 1 {
		t.Fatalf("expected exactly one active link after undo, got %d", got)
	}
}
