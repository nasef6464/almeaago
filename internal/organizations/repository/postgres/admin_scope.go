package postgres

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	orgdomain "github.com/nasef6464/almeaago/internal/organizations/domain"
)

type AdminScopeWriter struct{}

func NewAdminScopeWriter() *AdminScopeWriter {
	return &AdminScopeWriter{}
}

// SyncTx applies the admin account scope command inside the caller's
// transaction. It only sequences the scope steps; the caller owns the
// transaction boundary and commits or rolls back.
func (w *AdminScopeWriter) SyncTx(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) error {
	if command.RoleChanged {
		if err := revokeRoleChangeScopesTx(ctx, tx, command.UserID); err != nil {
			return err
		}
	}
	if err := w.syncSchoolMembershipTx(ctx, tx, command); err != nil {
		return err
	}
	if err := w.syncClassMembershipsTx(ctx, tx, command); err != nil {
		return err
	}
	if err := w.syncParentLinksTx(ctx, tx, command); err != nil {
		return err
	}
	return w.syncSupervisorScopesTx(ctx, tx, command)
}

// revokeRoleChangeScopesTx revokes the memberships and links that depended on
// the account's previous role before the new scope is applied.
func revokeRoleChangeScopesTx(ctx context.Context, tx pgx.Tx, userID string) error {
	if _, err := tx.Exec(ctx, `
			UPDATE school_memberships
			SET status = 'revoked', updated_at = now()
			WHERE user_id = $1::uuid
			  AND status = 'active'
		`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
			UPDATE class_memberships
			SET status = 'inactive',
			    left_at = COALESCE(left_at, now())
			WHERE user_id = $1::uuid
			  AND status = 'active'
		`, userID); err != nil {
		return err
	}
	if err := revokeParentLinksForAccount(ctx, tx, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
			UPDATE teaching_assignments
			SET status = 'revoked', updated_at = now()
			WHERE teacher_id = $1::uuid
			  AND status = 'active'
		`, userID); err != nil {
		return err
	}
	return nil
}

// syncSchoolMembershipTx replaces the account's active school membership with
// the requested school. Admins keep no school membership row.
func (w *AdminScopeWriter) syncSchoolMembershipTx(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) error {
	if command.SchoolID == nil {
		return nil
	}
	if _, err := tx.Exec(ctx, `
			UPDATE school_memberships
			SET status = 'revoked', updated_at = now()
			WHERE user_id = $1::uuid
			  AND status = 'active'
		`, command.UserID); err != nil {
		return err
	}

	schoolID := strings.TrimSpace(*command.SchoolID)
	if schoolID != "" && command.Role != identity.RoleAdmin {
		if command.Role == identity.RoleStudent {
			if err := enforceSchoolCapacityTx(ctx, tx, schoolID, "student", command.UserID); err != nil {
				return err
			}
		}
		tag, err := tx.Exec(ctx, `
				INSERT INTO school_memberships (
					school_id, user_id, role, status
				)
				SELECT s.id, u.id, $3, 'active'
				FROM schools s
				JOIN users u ON u.id = $1::uuid
				WHERE s.id = $2::uuid
				  AND s.status = 'active'
				ON CONFLICT (school_id, user_id, role)
				DO UPDATE SET status = 'active', updated_at = now()
			`, command.UserID, schoolID, string(command.Role))
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return orgdomain.ErrScopeNotFound
		}
	}
	return nil
}

// syncClassMembershipsTx applies the class scope: an explicit class list
// replaces active memberships; otherwise a school change keeps only the
// classes that belong to that school.
func (w *AdminScopeWriter) syncClassMembershipsTx(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) error {
	if command.ClassIDs != nil {
		return w.replaceClassMembershipsTx(ctx, tx, command)
	}
	if command.SchoolID == nil {
		return nil
	}
	return w.narrowClassMembershipsToSchoolTx(ctx, tx, command)
}

// replaceClassMembershipsTx deactivates the account's active class memberships
// and, for non-admin roles, reactivates each requested class scoped to the
// resolved school.
func (w *AdminScopeWriter) replaceClassMembershipsTx(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) error {
	if _, err := tx.Exec(ctx, `
			UPDATE class_memberships
			SET status = 'inactive',
			    left_at = COALESCE(left_at, now())
			WHERE user_id = $1::uuid
			  AND status = 'active'
		`, command.UserID); err != nil {
		return err
	}

	if command.Role != identity.RoleAdmin {
		schoolID, err := w.resolveSchoolID(ctx, tx, command)
		if err != nil {
			return err
		}
		for _, classID := range *command.ClassIDs {
			tag, err := tx.Exec(ctx, `
					INSERT INTO class_memberships (
						class_id, user_id, status, joined_at, left_at
					)
					SELECT c.id, u.id, 'active', now(), NULL
					FROM classes c
					JOIN users u ON u.id = $1::uuid
					WHERE c.id = $2::uuid
					  AND c.status = 'active'
					  AND ($3 = '' OR c.school_id = NULLIF($3,'')::uuid)
					ON CONFLICT (class_id, user_id)
					DO UPDATE SET
						status = 'active',
						joined_at = now(),
						left_at = NULL
				`, command.UserID, classID, schoolID)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				return orgdomain.ErrScopeNotFound
			}
		}
	}
	return nil
}

// narrowClassMembershipsToSchoolTx deactivates every active class membership
// when the target school is empty or the role is admin; otherwise it keeps
// active memberships in the target school and deactivates the rest.
func (w *AdminScopeWriter) narrowClassMembershipsToSchoolTx(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) error {
	schoolID := strings.TrimSpace(*command.SchoolID)
	if schoolID == "" || command.Role == identity.RoleAdmin {
		if _, err := tx.Exec(ctx, `
				UPDATE class_memberships
				SET status = 'inactive',
				    left_at = COALESCE(left_at, now())
				WHERE user_id = $1::uuid
				  AND status = 'active'
			`, command.UserID); err != nil {
			return err
		}
		return nil
	}
	if _, err := tx.Exec(ctx, `
				UPDATE class_memberships cm
				SET status = 'inactive',
				    left_at = COALESCE(left_at, now())
				WHERE cm.user_id = $1::uuid
				  AND cm.status = 'active'
				  AND NOT EXISTS (
					SELECT 1
					FROM classes c
					WHERE c.id = cm.class_id
					  AND c.school_id = $2::uuid
				  )
			`, command.UserID, schoolID); err != nil {
		return err
	}
	return nil
}

// syncParentLinksTx applies the parent scope: explicit or role-change updates
// revoke existing links and rebuild the parent's linked students; otherwise a
// school-only change moves active links to that school.
func (w *AdminScopeWriter) syncParentLinksTx(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) error {
	if command.LinkedStudentIDs != nil || command.RoleChanged {
		return w.replaceParentLinksTx(ctx, tx, command)
	}
	if command.SchoolID != nil && command.Role == identity.RoleParent {
		return w.moveParentLinksToSchoolTx(ctx, tx, command)
	}
	return nil
}

// replaceParentLinksTx revokes every active parent link for the account and,
// for the parent role, links the requested students to the resolved school.
func (w *AdminScopeWriter) replaceParentLinksTx(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) error {
	if err := revokeParentLinksForAccount(ctx, tx, command.UserID); err != nil {
		return err
	}

	if command.Role == identity.RoleParent && command.LinkedStudentIDs != nil {
		schoolID, err := w.resolveSchoolID(ctx, tx, command)
		if err != nil {
			return err
		}
		for _, studentID := range *command.LinkedStudentIDs {
			tag, err := tx.Exec(ctx, `
					INSERT INTO parent_student_relationships (
						parent_user_id,
						student_user_id,
						school_id,
						status,
						source
					)
					SELECT
						p.id,
						s.id,
						CASE
							WHEN $3 = '' THEN NULL
							ELSE (
								SELECT school.id
								FROM schools school
								WHERE school.id = $3::uuid
							)
						END,
						'active',
						'admin'
					FROM users p
					JOIN users s ON s.id = $2::uuid
					WHERE p.id = $1::uuid
					  AND EXISTS (
						SELECT 1
						FROM user_roles ur
						WHERE ur.user_id = s.id
						  AND ur.role = 'student'
					  )
				`, command.UserID, studentID, schoolID)
			if err != nil {
				return err
			}
			// A missing/non-student ID must fail the whole transaction so
			// prior links survive; silently dropping it would fake success.
			if tag.RowsAffected() != 1 {
				return identity.ErrConflict
			}
		}
	}
	return nil
}

// moveParentLinksToSchoolTx invalidates pending parent undo windows and moves
// active parent links to the requested school, or to no school when the target
// is empty.
func (w *AdminScopeWriter) moveParentLinksToSchoolTx(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) error {
	if err := invalidateParentUndoForAccount(ctx, tx, command.UserID); err != nil {
		return err
	}
	schoolID := strings.TrimSpace(*command.SchoolID)
	if schoolID == "" {
		_, err := tx.Exec(ctx, `
				UPDATE parent_student_relationships
				SET school_id = NULL, updated_at = now()
				WHERE parent_user_id = $1::uuid
				  AND status = 'active'
			`, command.UserID)
		if err != nil {
			return err
		}
	} else {
		// Explicit error for a nonexistent/inactive school, even when the
		// parent has no active links yet (never silently store NULL).
		var exists bool
		if err := tx.QueryRow(ctx,
			"SELECT EXISTS (SELECT 1 FROM schools WHERE id = $1::uuid AND status = 'active')",
			schoolID,
		).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return orgdomain.ErrScopeNotFound
		}
		if _, err := tx.Exec(ctx, `
				UPDATE parent_student_relationships
				SET school_id = $2::uuid,
				    updated_at = now()
				WHERE parent_user_id = $1::uuid
				  AND status = 'active'
			`, command.UserID, schoolID); err != nil {
			return err
		}
	}
	return nil
}

func (w *AdminScopeWriter) syncSupervisorScopesTx(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) error {
	if !command.RoleChanged && command.SchoolID == nil && command.ClassIDs == nil {
		return nil
	}

	if _, err := tx.Exec(ctx, `
		UPDATE school_supervisor_scopes
		SET status = 'revoked', updated_at = now()
		WHERE supervisor_user_id = $1::uuid
		  AND status = 'active'
	`, command.UserID); err != nil {
		return err
	}

	if command.Role != identity.RoleSupervisor {
		return nil
	}

	schoolID, err := w.resolveSchoolID(ctx, tx, command)
	if err != nil {
		return err
	}
	if schoolID == "" {
		return nil
	}

	classIDs := make([]string, 0, 8)
	if command.ClassIDs != nil {
		classIDs = append(classIDs, (*command.ClassIDs)...)
	} else {
		rows, err := tx.Query(ctx, `
			SELECT cm.class_id::text
			FROM class_memberships cm
			JOIN classes c ON c.id = cm.class_id
			WHERE cm.user_id = $1::uuid
			  AND cm.status = 'active'
			  AND c.school_id = $2::uuid
			  AND c.status = 'active'
			ORDER BY cm.joined_at DESC
		`, command.UserID, schoolID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var classID string
			if err := rows.Scan(&classID); err != nil {
				return err
			}
			classIDs = append(classIDs, classID)
		}
		if err := rows.Err(); err != nil {
			return err
		}
	}

	if len(classIDs) == 0 {
		_, err := tx.Exec(ctx, `
			INSERT INTO school_supervisor_scopes (
				school_id,
				supervisor_user_id,
				scope_type,
				class_id,
				status
			)
			VALUES ($1::uuid, $2::uuid, 'school', NULL, 'active')
			ON CONFLICT DO NOTHING
		`, schoolID, command.UserID)
		return err
	}

	for _, classID := range classIDs {
		tag, err := tx.Exec(ctx, `
			INSERT INTO school_supervisor_scopes (
				school_id,
				supervisor_user_id,
				scope_type,
				class_id,
				status
			)
			SELECT
				c.school_id,
				$2::uuid,
				'class',
				c.id,
				'active'
			FROM classes c
			WHERE c.id = $1::uuid
			  AND c.school_id = $3::uuid
			  AND c.status = 'active'
			ON CONFLICT DO NOTHING
		`, classID, command.UserID, schoolID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return orgdomain.ErrScopeNotFound
		}
	}
	return nil
}

func (w *AdminScopeWriter) resolveSchoolID(
	ctx context.Context,
	tx pgx.Tx,
	command orgdomain.AdminAccountScopeCommand,
) (string, error) {
	if command.SchoolID != nil {
		return strings.TrimSpace(*command.SchoolID), nil
	}

	var schoolID string
	err := tx.QueryRow(ctx, `
		SELECT school_id::text
		FROM school_memberships
		WHERE user_id = $1::uuid
		  AND status = 'active'
		ORDER BY updated_at DESC, created_at DESC
		LIMIT 1
	`, command.UserID).Scan(&schoolID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return schoolID, err
}

func (w *AdminScopeWriter) SnapshotTx(
	ctx context.Context,
	tx pgx.Tx,
	userID string,
) (orgdomain.AdminAccountScopeSnapshot, error) {
	var snapshot orgdomain.AdminAccountScopeSnapshot
	err := tx.QueryRow(ctx, `
		SELECT
			COALESCE((
				SELECT sm.school_id::text
				FROM school_memberships sm
				WHERE sm.user_id = u.id
				  AND sm.status = 'active'
				ORDER BY sm.updated_at DESC, sm.created_at DESC
				LIMIT 1
			), ''),
			ARRAY(
				SELECT cm.class_id::text
				FROM class_memberships cm
				WHERE cm.user_id = u.id
				  AND cm.status = 'active'
				ORDER BY cm.joined_at DESC
			)::text[],
			ARRAY(
				SELECT ps.student_user_id::text
				FROM parent_student_relationships ps
				WHERE ps.parent_user_id = u.id
				  AND ps.status = 'active'
				ORDER BY ps.created_at DESC
			)::text[]
		FROM users u
		WHERE u.id = $1::uuid
	`, userID).Scan(
		&snapshot.SchoolID,
		&snapshot.ClassIDs,
		&snapshot.LinkedStudentIDs,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return orgdomain.AdminAccountScopeSnapshot{}, orgdomain.ErrScopeNotFound
	}
	if err != nil {
		return orgdomain.AdminAccountScopeSnapshot{}, err
	}
	if snapshot.ClassIDs == nil {
		snapshot.ClassIDs = []string{}
	}
	if snapshot.LinkedStudentIDs == nil {
		snapshot.LinkedStudentIDs = []string{}
	}
	return snapshot, nil
}
