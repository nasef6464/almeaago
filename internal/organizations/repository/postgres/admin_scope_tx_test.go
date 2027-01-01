package postgres

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	orgdomain "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// adminScopeRecordingTx records the statements SyncTx issues without owning or
// closing a transaction. Only Exec and QueryRow are used by SyncTx; every other
// pgx.Tx method stays on the embedded nil interface and fails loudly if called.
type adminScopeRecordingTx struct {
	pgx.Tx
	steps        []adminScopeRecordedStep
	rowsAffected []int64
	execCalls    int
	failAtExec   int
	failErr      error
	schoolExists bool
}

type adminScopeRecordedStep struct {
	kind string
	sql  string
	args []any
}

func (tx *adminScopeRecordingTx) Exec(_ context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	tx.steps = append(tx.steps, adminScopeRecordedStep{kind: "exec", sql: sql, args: append([]any(nil), args...)})
	tx.execCalls++
	if tx.failAtExec > 0 && tx.execCalls == tx.failAtExec {
		return pgconn.CommandTag{}, tx.failErr
	}
	rows := int64(1)
	if index := tx.execCalls - 1; index < len(tx.rowsAffected) {
		rows = tx.rowsAffected[index]
	}
	return pgconn.NewCommandTag(fmt.Sprintf("UPDATE %d", rows)), nil
}

func (tx *adminScopeRecordingTx) QueryRow(_ context.Context, sql string, args ...any) pgx.Row {
	tx.steps = append(tx.steps, adminScopeRecordedStep{kind: "query_row", sql: sql, args: append([]any(nil), args...)})
	return adminScopeBoolRow{value: tx.schoolExists}
}

type adminScopeBoolRow struct{ value bool }

func (r adminScopeBoolRow) Scan(dest ...any) error {
	target, ok := dest[0].(*bool)
	if !ok {
		return fmt.Errorf("admin scope test: unexpected scan destination %T", dest[0])
	}
	*target = r.value
	return nil
}

func adminScopeNormalizedSQL(sql string) string {
	return strings.Join(strings.Fields(sql), " ")
}

type adminScopeStepWant struct {
	kind      string
	sqlPrefix string
	args      []any
}

func adminScopeStepTrace(steps []adminScopeRecordedStep) string {
	parts := make([]string, 0, len(steps))
	for index, step := range steps {
		parts = append(parts, fmt.Sprintf("%d %s %s", index+1, step.kind, adminScopeNormalizedSQL(step.sql)))
	}
	return strings.Join(parts, " | ")
}

func assertAdminScopeSteps(t *testing.T, tx *adminScopeRecordingTx, want []adminScopeStepWant) {
	t.Helper()
	if len(tx.steps) != len(want) {
		t.Fatalf("expected %d transaction steps, got %d: %s", len(want), len(tx.steps), adminScopeStepTrace(tx.steps))
	}
	for index, expected := range want {
		got := tx.steps[index]
		if got.kind != expected.kind {
			t.Fatalf("step %d: expected %s, got %s: %s", index+1, expected.kind, got.kind, adminScopeNormalizedSQL(got.sql))
		}
		if normalized := adminScopeNormalizedSQL(got.sql); !strings.HasPrefix(normalized, expected.sqlPrefix) {
			t.Fatalf("step %d: expected SQL starting with %q, got %q", index+1, expected.sqlPrefix, normalized)
		}
		if !reflect.DeepEqual(got.args, expected.args) {
			t.Fatalf("step %d: expected args %#v, got %#v", index+1, expected.args, got.args)
		}
	}
}

// SyncTx is a fixed sequence of scope steps inside the caller's transaction.
// These cases pin the statement order and bind arguments across role changes,
// school, class, parent, and supervisor updates so the decomposition stays
// behavior-preserving without a database.
func TestSyncTxPreservesTransactionStepOrder(t *testing.T) {
	const userID = "user-1"
	schoolID := "school-1"
	emptySchoolID := ""
	classIDs := []string{"class-1"}
	studentIDs := []string{"student-1"}

	tests := []struct {
		name    string
		command orgdomain.AdminAccountScopeCommand
		want    []adminScopeStepWant
	}{
		{
			name: "role change",
			command: orgdomain.AdminAccountScopeCommand{
				UserID: userID, Role: identity.RoleTeacher, RoleChanged: true,
			},
			want: []adminScopeStepWant{
				{"exec", "UPDATE school_memberships SET status = 'revoked'", []any{userID}},
				{"exec", "UPDATE class_memberships SET status = 'inactive'", []any{userID}},
				{"exec", "UPDATE parent_student_relationships SET status = 'revoked'", []any{userID}},
				{"exec", "UPDATE teaching_assignments SET status = 'revoked'", []any{userID}},
				{"exec", "UPDATE parent_student_relationships SET status = 'revoked'", []any{userID}},
				{"exec", "UPDATE school_supervisor_scopes SET status = 'revoked'", []any{userID}},
			},
		},
		{
			name: "teacher school and class selection",
			command: orgdomain.AdminAccountScopeCommand{
				UserID: userID, Role: identity.RoleTeacher, SchoolID: &schoolID, ClassIDs: &classIDs,
			},
			want: []adminScopeStepWant{
				{"exec", "UPDATE school_memberships SET status = 'revoked'", []any{userID}},
				{"exec", "INSERT INTO school_memberships (", []any{userID, schoolID, "teacher"}},
				{"exec", "UPDATE class_memberships SET status = 'inactive'", []any{userID}},
				{"exec", "INSERT INTO class_memberships (", []any{userID, "class-1", schoolID}},
				{"exec", "UPDATE school_supervisor_scopes SET status = 'revoked'", []any{userID}},
			},
		},
		{
			name: "parent school cleared",
			command: orgdomain.AdminAccountScopeCommand{
				UserID: userID, Role: identity.RoleParent, SchoolID: &emptySchoolID,
			},
			want: []adminScopeStepWant{
				{"exec", "UPDATE school_memberships SET status = 'revoked'", []any{userID}},
				{"exec", "UPDATE class_memberships SET status = 'inactive'", []any{userID}},
				{"exec", "UPDATE parent_student_relationships SET undo_until = NULL", []any{userID}},
				{"exec", "UPDATE parent_student_relationships SET school_id = NULL", []any{userID}},
				{"exec", "UPDATE school_supervisor_scopes SET status = 'revoked'", []any{userID}},
			},
		},
		{
			name: "parent relink with school",
			command: orgdomain.AdminAccountScopeCommand{
				UserID: userID, Role: identity.RoleParent, SchoolID: &schoolID, LinkedStudentIDs: &studentIDs,
			},
			want: []adminScopeStepWant{
				{"exec", "UPDATE school_memberships SET status = 'revoked'", []any{userID}},
				{"exec", "INSERT INTO school_memberships (", []any{userID, schoolID, "parent"}},
				{"exec", "UPDATE class_memberships cm SET status = 'inactive'", []any{userID, schoolID}},
				{"exec", "UPDATE parent_student_relationships SET status = 'revoked'", []any{userID}},
				{"exec", "INSERT INTO parent_student_relationships (", []any{userID, "student-1", schoolID}},
				{"exec", "UPDATE school_supervisor_scopes SET status = 'revoked'", []any{userID}},
			},
		},
		{
			name: "supervisor explicit class scope",
			command: orgdomain.AdminAccountScopeCommand{
				UserID: userID, Role: identity.RoleSupervisor, SchoolID: &schoolID, ClassIDs: &classIDs,
			},
			want: []adminScopeStepWant{
				{"exec", "UPDATE school_memberships SET status = 'revoked'", []any{userID}},
				{"exec", "INSERT INTO school_memberships (", []any{userID, schoolID, "supervisor"}},
				{"exec", "UPDATE class_memberships SET status = 'inactive'", []any{userID}},
				{"exec", "INSERT INTO class_memberships (", []any{userID, "class-1", schoolID}},
				{"exec", "UPDATE school_supervisor_scopes SET status = 'revoked'", []any{userID}},
				{"exec", "INSERT INTO school_supervisor_scopes (", []any{"class-1", userID, schoolID}},
			},
		},
	}

	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			tx := &adminScopeRecordingTx{}
			if err := NewAdminScopeWriter().SyncTx(context.Background(), tx, testCase.command); err != nil {
				t.Fatalf("SyncTx: %v", err)
			}
			assertAdminScopeSteps(t, tx, testCase.want)
		})
	}
}

// A school-only move for a parent updates active links, then verifies the
// target school is active before the supervisor scope step runs.
func TestSyncTxParentSchoolMoveChecksActiveSchool(t *testing.T) {
	const userID = "user-1"
	schoolID := "school-1"
	command := orgdomain.AdminAccountScopeCommand{
		UserID: userID, Role: identity.RoleParent, SchoolID: &schoolID,
	}

	t.Run("active school", func(t *testing.T) {
		tx := &adminScopeRecordingTx{schoolExists: true}
		if err := NewAdminScopeWriter().SyncTx(context.Background(), tx, command); err != nil {
			t.Fatalf("SyncTx: %v", err)
		}
		assertAdminScopeSteps(t, tx, []adminScopeStepWant{
			{"exec", "UPDATE school_memberships SET status = 'revoked'", []any{userID}},
			{"exec", "INSERT INTO school_memberships (", []any{userID, schoolID, "parent"}},
			{"exec", "UPDATE class_memberships cm SET status = 'inactive'", []any{userID, schoolID}},
			{"exec", "UPDATE parent_student_relationships SET undo_until = NULL", []any{userID}},
			{"query_row", "SELECT EXISTS (SELECT 1 FROM schools WHERE id = $1::uuid AND status = 'active')", []any{schoolID}},
			{"exec", "UPDATE parent_student_relationships SET school_id = $2::uuid", []any{userID, schoolID}},
			{"exec", "UPDATE school_supervisor_scopes SET status = 'revoked'", []any{userID}},
		})
	})

	t.Run("inactive school", func(t *testing.T) {
		tx := &adminScopeRecordingTx{schoolExists: false}
		err := NewAdminScopeWriter().SyncTx(context.Background(), tx, command)
		if !errors.Is(err, orgdomain.ErrScopeNotFound) {
			t.Fatalf("expected ErrScopeNotFound, got %v", err)
		}
		if len(tx.steps) != 5 {
			t.Fatalf("expected the school existence check to stop the transaction after 5 steps, got %d: %s", len(tx.steps), adminScopeStepTrace(tx.steps))
		}
		last := tx.steps[len(tx.steps)-1]
		if last.kind != "query_row" || !strings.HasPrefix(adminScopeNormalizedSQL(last.sql), "SELECT EXISTS (SELECT 1 FROM schools") {
			t.Fatalf("expected school existence check as the last step, got %s %q", last.kind, adminScopeNormalizedSQL(last.sql))
		}
	})
}

func TestSyncTxStopsAtFirstTransactionError(t *testing.T) {
	const userID = "user-1"
	schoolID := "school-1"
	classIDs := []string{"class-1"}
	sentinel := errors.New("class membership update failed")
	tx := &adminScopeRecordingTx{failAtExec: 3, failErr: sentinel}
	err := NewAdminScopeWriter().SyncTx(context.Background(), tx, orgdomain.AdminAccountScopeCommand{
		UserID: userID, Role: identity.RoleTeacher, SchoolID: &schoolID, ClassIDs: &classIDs,
	})
	if !errors.Is(err, sentinel) {
		t.Fatalf("expected sentinel error, got %v", err)
	}
	if len(tx.steps) != 3 {
		t.Fatalf("expected no statements after the failing call, got %d: %s", len(tx.steps), adminScopeStepTrace(tx.steps))
	}
	if got := adminScopeNormalizedSQL(tx.steps[2].sql); !strings.HasPrefix(got, "UPDATE class_memberships SET status = 'inactive'") {
		t.Fatalf("expected failure on class membership deactivation, got %q", got)
	}
}

func TestSyncTxReportsScopeNotFoundWhenScopeInsertMatchesNoRow(t *testing.T) {
	const userID = "user-1"
	schoolID := "school-1"
	classIDs := []string{"class-1"}
	command := orgdomain.AdminAccountScopeCommand{
		UserID: userID, Role: identity.RoleTeacher, SchoolID: &schoolID, ClassIDs: &classIDs,
	}
	writer := NewAdminScopeWriter()

	t.Run("school membership", func(t *testing.T) {
		tx := &adminScopeRecordingTx{rowsAffected: []int64{1, 0}}
		err := writer.SyncTx(context.Background(), tx, command)
		if !errors.Is(err, orgdomain.ErrScopeNotFound) {
			t.Fatalf("expected ErrScopeNotFound, got %v", err)
		}
		if len(tx.steps) != 2 {
			t.Fatalf("expected the school membership insert to stop the transaction, got %d steps: %s", len(tx.steps), adminScopeStepTrace(tx.steps))
		}
	})

	t.Run("class membership", func(t *testing.T) {
		tx := &adminScopeRecordingTx{rowsAffected: []int64{1, 1, 1, 0}}
		err := writer.SyncTx(context.Background(), tx, command)
		if !errors.Is(err, orgdomain.ErrScopeNotFound) {
			t.Fatalf("expected ErrScopeNotFound, got %v", err)
		}
		if len(tx.steps) != 4 {
			t.Fatalf("expected the class membership insert to stop the transaction, got %d steps: %s", len(tx.steps), adminScopeStepTrace(tx.steps))
		}
	})
}
