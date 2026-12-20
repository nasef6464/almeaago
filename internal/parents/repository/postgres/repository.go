package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	parents "github.com/nasef6464/almeaago/internal/parents/domain"
)

var (
	ErrNotFound = parents.ErrNotFound
	ErrConflict = parents.ErrConflict
)

type ParentAuthorityLocker interface {
	LockParentAuthorityTx(context.Context, pgx.Tx, string, string) (bool, error)
}

type DiscountReleaser interface {
	ReleaseDiscountTx(context.Context, pgx.Tx, string) error
}

type Repository struct {
	authority ParentAuthorityLocker
	discounts DiscountReleaser
	db        *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

func NewWithApprovalGateways(db *pgxpool.Pool, authority ParentAuthorityLocker, discounts DiscountReleaser) *Repository {
	return &Repository{db: db, authority: authority, discounts: discounts}
}

func (r *Repository) ListPendingApprovals(ctx context.Context, studentIDs []string) ([]parents.PaymentApproval, error) {
	if len(studentIDs) == 0 {
		return []parents.PaymentApproval{}, nil
	}
	rows, err := r.db.Query(ctx, `
		SELECT
			req.id::text,
			req.user_id::text,
			COALESCE(NULLIF(btrim(u.name), ''), u.email),
			req.product_id::text,
			req.product_name,
			COALESCE(prod.product_type, 'course'),
			req.final_amount_minor,
			req.currency,
			req.status,
			req.parent_approval_status,
			req.revision,
			req.created_at
		FROM commerce_payment_requests req
		JOIN users u
		  ON u.id = req.user_id
		LEFT JOIN commerce_products prod
		  ON prod.id = req.product_id
		WHERE req.user_id::text = ANY($1::text[])
		  AND req.status = 'pending'
		  AND req.parent_approval_status = 'pending'
		ORDER BY req.created_at DESC, req.id DESC
	`, studentIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]parents.PaymentApproval, 0)
	for rows.Next() {
		var row parents.PaymentApproval
		if err = rows.Scan(
			&row.ID,
			&row.StudentID,
			&row.StudentName,
			&row.ProductID,
			&row.ProductName,
			&row.ProductType,
			&row.FinalAmountMinor,
			&row.Currency,
			&row.Status,
			&row.ParentApprovalStatus,
			&row.Revision,
			&row.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, row)
	}
	return items, rows.Err()
}

// Preserve the former id::text equality for malformed and noncanonical input
// while allowing both statements to use the UUID primary key.
func paymentRequestID(raw string) (pgtype.UUID, bool) {
	raw = strings.TrimSpace(raw)
	var id pgtype.UUID
	err := id.Scan(raw)
	return id, err == nil && id.Valid && id.String() == raw
}

func (r *Repository) GetApprovalTarget(ctx context.Context, requestID string) (studentID, status, parentStatus string, revision int, err error) {
	id, ok := paymentRequestID(requestID)
	if !ok {
		return "", "", "", 0, ErrNotFound
	}
	err = r.db.QueryRow(ctx, `
		SELECT user_id::text, status, parent_approval_status, revision
		FROM commerce_payment_requests
		WHERE id = $1
	`, id).Scan(&studentID, &status, &parentStatus, &revision)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", "", 0, ErrNotFound
	}
	return studentID, status, parentStatus, revision, err
}

func (r *Repository) DecideApproval(
	ctx context.Context,
	requestID string,
	parentUserID string,
	decision string,
	expectedRevision int,
) (parents.PaymentApproval, error) {
	id, valid := paymentRequestID(requestID)
	if !valid || (decision != "rejected" && decision != "approved") {
		return parents.PaymentApproval{}, ErrConflict
	}
	if r.authority == nil || r.discounts == nil {
		return parents.PaymentApproval{}, errors.New("parent approval gateways are not configured")
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return parents.PaymentApproval{}, err
	}
	defer tx.Rollback(ctx)
	var query string
	if decision == "rejected" {
		query = `
			UPDATE commerce_payment_requests req
			SET parent_approval_status = 'rejected',
				status = 'rejected',
				parent_approved_by = $2::uuid,
				parent_approved_at = now(),
				reviewed_by = $2::uuid,
				reviewed_at = now(),
				reviewer_notes = 'رفض ولي الأمر',
				revision = req.revision + 1,
				updated_at = now()
			WHERE req.id = $1
			  AND req.status = 'pending'
			  AND req.parent_approval_status = 'pending'
			  AND req.revision = $3
			RETURNING
				req.id::text,
				req.user_id::text,
				req.product_id::text,
				req.product_name,
				req.final_amount_minor,
				req.currency,
				req.status,
				req.parent_approval_status,
				req.revision,
				req.created_at
		`
	} else {
		query = `
			UPDATE commerce_payment_requests req
			SET parent_approval_status = 'approved',
				parent_approved_by = $2::uuid,
				parent_approved_at = now(),
				revision = req.revision + 1,
				updated_at = now()
			WHERE req.id = $1
			  AND req.status = 'pending'
			  AND req.parent_approval_status = 'pending'
			  AND req.revision = $3
			RETURNING
				req.id::text,
				req.user_id::text,
				req.product_id::text,
				req.product_name,
				req.final_amount_minor,
				req.currency,
				req.status,
				req.parent_approval_status,
				req.revision,
				req.created_at
		`
	}
	var out parents.PaymentApproval
	err = tx.QueryRow(ctx, query, id, strings.TrimSpace(parentUserID), expectedRevision).Scan(
		&out.ID,
		&out.StudentID,
		&out.ProductID,
		&out.ProductName,
		&out.FinalAmountMinor,
		&out.Currency,
		&out.Status,
		&out.ParentApprovalStatus,
		&out.Revision,
		&out.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return parents.PaymentApproval{}, ErrConflict
	}
	if err != nil {
		return parents.PaymentApproval{}, err
	}
	// Recheck the actual payment owner under lock. A link can be revoked
	// after the service resolved the list of children.
	allowed, err := r.authority.LockParentAuthorityTx(ctx, tx, strings.TrimSpace(parentUserID), out.StudentID)
	if err != nil {
		return parents.PaymentApproval{}, err
	}
	if !allowed {
		return parents.PaymentApproval{}, parents.ErrForbidden
	}
	if decision == "rejected" {
		if err = r.discounts.ReleaseDiscountTx(ctx, tx, out.ID); err != nil {
			return parents.PaymentApproval{}, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return parents.PaymentApproval{}, err
	}
	return out, nil
}

// RevokeStudentLink revokes every active relationship row for the pair,
// stamps who revoked and the undo deadline, and writes one audit row per
// relationship in the same transaction: no unlink without an audit trail.
func (r *Repository) RevokeStudentLink(ctx context.Context, parentUserID, studentUserID string, undoUntil time.Time) (time.Time, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return time.Time{}, err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, `
		UPDATE parent_student_relationships
		SET status = 'revoked',
			revoked_at = now(),
			revoked_by_user_id = $1::uuid,
			undo_until = $3,
			updated_at = now()
		WHERE parent_user_id::text = $1
		  AND student_user_id::text = $2
		  AND status = 'active'
		RETURNING id::text, revoked_at
	`, strings.TrimSpace(parentUserID), strings.TrimSpace(studentUserID), undoUntil)
	if err != nil {
		return time.Time{}, err
	}
	type revokedRow struct {
		id string
		at time.Time
	}
	var revoked []revokedRow
	for rows.Next() {
		var row revokedRow
		if err = rows.Scan(&row.id, &row.at); err != nil {
			rows.Close()
			return time.Time{}, err
		}
		revoked = append(revoked, row)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return time.Time{}, err
	}
	if len(revoked) == 0 {
		return time.Time{}, ErrNotFound
	}
	metadata, _ := json.Marshal(map[string]any{
		"studentId": strings.TrimSpace(studentUserID),
		"undoUntil": undoUntil.UTC().Format(time.RFC3339),
	})
	for _, row := range revoked {
		if _, err = tx.Exec(ctx, `
			INSERT INTO audit_logs(actor_user_id, action, resource_type, resource_id, status, metadata)
			VALUES($1::uuid, 'parent.student_unlinked', 'parent_student_relationship', $2, 'success', $3::jsonb)
		`, strings.TrimSpace(parentUserID), row.id, string(metadata)); err != nil {
			return time.Time{}, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return time.Time{}, err
	}
	return revoked[0].at, nil
}

// RestoreStudentLink undoes a revocation inside its undo window, restoring
// one latest row per (parent, student, school), with matching audit entries.
func (r *Repository) RestoreStudentLink(ctx context.Context, parentUserID, studentUserID string) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, `
		WITH eligible AS (
			SELECT DISTINCT ON (COALESCE(ps.school_id, '00000000-0000-0000-0000-000000000000'::uuid))
				ps.id
			FROM parent_student_relationships ps
			WHERE ps.parent_user_id::text = $1
			  AND ps.student_user_id::text = $2
			  AND ps.status = 'revoked'
			  AND ps.undo_until IS NOT NULL
			  AND ps.undo_until > now()
			  AND ps.revoked_by_user_id = ps.parent_user_id
			  AND EXISTS (
				SELECT 1 FROM users student
				JOIN user_roles role ON role.user_id = student.id
				WHERE student.id = ps.student_user_id
				  AND student.status = 'active'
				  AND role.role = 'student'
			  )
			  AND (
				ps.school_id IS NULL OR (
					EXISTS (SELECT 1 FROM schools school WHERE school.id = ps.school_id AND school.status = 'active')
					AND EXISTS (
						SELECT 1 FROM school_memberships sm
						WHERE sm.school_id = ps.school_id
						  AND sm.user_id = ps.student_user_id
						  AND sm.role = 'student'
						  AND sm.status = 'active'
					)
				)
			  )
			  AND NOT EXISTS (
				SELECT 1 FROM parent_student_relationships active
				WHERE active.parent_user_id = ps.parent_user_id
				  AND active.student_user_id = ps.student_user_id
				  AND COALESCE(active.school_id, '00000000-0000-0000-0000-000000000000'::uuid)
				    = COALESCE(ps.school_id, '00000000-0000-0000-0000-000000000000'::uuid)
				  AND active.status = 'active'
			  )
			ORDER BY COALESCE(ps.school_id, '00000000-0000-0000-0000-000000000000'::uuid),
				ps.revoked_at DESC NULLS LAST, ps.id DESC
		)
		UPDATE parent_student_relationships ps
		SET status = 'active',
			revoked_at = NULL,
			revoked_by_user_id = NULL,
			undo_until = NULL,
			updated_at = now()
		WHERE ps.id IN (SELECT id FROM eligible)
		RETURNING ps.id::text
	`, strings.TrimSpace(parentUserID), strings.TrimSpace(studentUserID))
	if err != nil {
		return err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		ids = append(ids, id)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return err
	}
	if len(ids) == 0 {
		return ErrNotFound
	}
	metadata, _ := json.Marshal(map[string]any{"studentId": strings.TrimSpace(studentUserID)})
	for _, id := range ids {
		if _, err = tx.Exec(ctx, `
			INSERT INTO audit_logs(actor_user_id, action, resource_type, resource_id, status, metadata)
			VALUES($1::uuid, 'parent.student_link_restored', 'parent_student_relationship', $2, 'success', $3::jsonb)
		`, strings.TrimSpace(parentUserID), id, string(metadata)); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (r *Repository) RecentlyUnlinkedStudents(ctx context.Context, parentUserID string) ([]parents.RecentlyUnlinkedStudent, error) {
	rows, err := r.db.Query(ctx, `
		SELECT ps.student_user_id::text,
			COALESCE(NULLIF(btrim(u.name), ''), u.email),
			MAX(ps.revoked_at),
			MAX(ps.undo_until)
		FROM parent_student_relationships ps
		JOIN users u ON u.id = ps.student_user_id AND u.status = 'active'
		WHERE ps.parent_user_id::text = $1
		  AND ps.status = 'revoked'
		  AND ps.undo_until IS NOT NULL
		  AND ps.undo_until > now()
		  AND ps.revoked_by_user_id = ps.parent_user_id
		  AND EXISTS (SELECT 1 FROM user_roles role WHERE role.user_id = u.id AND role.role = 'student')
		  AND (
			ps.school_id IS NULL OR (
				EXISTS (SELECT 1 FROM schools school WHERE school.id = ps.school_id AND school.status = 'active')
				AND EXISTS (
					SELECT 1 FROM school_memberships sm
					WHERE sm.school_id = ps.school_id
					  AND sm.user_id = ps.student_user_id
					  AND sm.role = 'student'
					  AND sm.status = 'active'
				)
			)
		  )
		  AND NOT EXISTS (
			SELECT 1 FROM parent_student_relationships active
			WHERE active.parent_user_id = ps.parent_user_id
			  AND active.student_user_id = ps.student_user_id
			  AND COALESCE(active.school_id, '00000000-0000-0000-0000-000000000000'::uuid)
			    = COALESCE(ps.school_id, '00000000-0000-0000-0000-000000000000'::uuid)
			  AND active.status = 'active'
		  )
		GROUP BY ps.student_user_id, u.name, u.email
		ORDER BY MAX(ps.revoked_at) DESC
		LIMIT 50
	`, strings.TrimSpace(parentUserID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]parents.RecentlyUnlinkedStudent, 0)
	for rows.Next() {
		var item parents.RecentlyUnlinkedStudent
		if err = rows.Scan(&item.StudentID, &item.Name, &item.UnlinkedAt, &item.UndoUntil); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
