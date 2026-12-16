package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// revokeParentLinksForAccount revokes every active parent link for the account
// and clears any pending parent undo window. Admin and role decisions supersede
// the parent's 7-day undo, and a later parent unlink must not be confused with
// a revoked row that predates the admin decision.
func revokeParentLinksForAccount(ctx context.Context, tx pgx.Tx, parentUserID string) error {
	_, err := tx.Exec(ctx, `
		UPDATE parent_student_relationships
		SET status = 'revoked',
			revoked_at = CASE WHEN status = 'active' THEN now() ELSE revoked_at END,
			revoked_by_user_id = CASE WHEN status = 'active' THEN NULL ELSE revoked_by_user_id END,
			undo_until = NULL,
			updated_at = now()
		WHERE parent_user_id::text = $1
		  AND (status = 'active' OR undo_until IS NOT NULL)
	`, parentUserID)
	return err
}

// invalidateParentUndoForAccount clears pending undo windows without revoking
// active links. Used when an admin moves the account's active school scope.
func invalidateParentUndoForAccount(ctx context.Context, tx pgx.Tx, parentUserID string) error {
	_, err := tx.Exec(ctx, `
		UPDATE parent_student_relationships
		SET undo_until = NULL, updated_at = now()
		WHERE parent_user_id::text = $1
		  AND undo_until IS NOT NULL
	`, parentUserID)
	return err
}

// revokeParentLinksForSchool revokes active links in an archived school and
// clears pending parent undo windows for rows in that school.
func revokeParentLinksForSchool(ctx context.Context, tx pgx.Tx, schoolID string) error {
	_, err := tx.Exec(ctx, `
		UPDATE parent_student_relationships
		SET status = 'revoked',
			revoked_at = CASE WHEN status = 'active' THEN now() ELSE revoked_at END,
			revoked_by_user_id = CASE WHEN status = 'active' THEN NULL ELSE revoked_by_user_id END,
			undo_until = NULL,
			updated_at = now()
		WHERE school_id = $1::uuid
		  AND (status = 'active' OR undo_until IS NOT NULL)
	`, schoolID)
	return err
}
