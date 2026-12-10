package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

var ErrCoursePurchaseRequired = contentapp.ErrCoursePurchaseRequired

func (r *Repository) EnrollFreeCourse(ctx context.Context, userID, courseID string) (content.CourseEnrollmentResponse, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return content.CourseEnrollmentResponse{}, err
	}
	defer tx.Rollback(ctx)

	var title string
	var isPublished, isVisible bool
	var workflowStatus string
	var editorHasPositivePrice bool
	err = tx.QueryRow(ctx, `
		SELECT title, is_published, is_visible, workflow_status,
		       CASE jsonb_typeof(presentation->'price')
		         WHEN 'number' THEN presentation->'price' > '0'::jsonb
		         WHEN 'string' THEN (presentation->>'price') ~ '^[0-9]+(\.[0-9]+)?$'
		                            AND (presentation->>'price') ~ '[1-9]'
		         ELSE false
		       END
		FROM courses
		WHERE id = $1::uuid
		FOR NO KEY UPDATE
	`, courseID).Scan(&title, &isPublished, &isVisible, &workflowStatus, &editorHasPositivePrice)
	if errors.Is(err, pgx.ErrNoRows) {
		return content.CourseEnrollmentResponse{}, content.ErrNotFound
	}
	if err != nil {
		return content.CourseEnrollmentResponse{}, err
	}
	if !isPublished || !isVisible || workflowStatus != "approved" {
		return content.CourseEnrollmentResponse{}, content.ErrNotFound
	}

	var productID, accessMode, productStatus string
	var priceMinor int64
	var productVisible bool
	// Do not hide inactive/archived offers from the lookup: they must not
	// fall through to legacy free provisioning. Lock the canonical row until
	// the entitlement is committed, including any concurrent price update.
	readOffer := func() error {
		return tx.QueryRow(ctx, `
			SELECT id::text, access_mode, price_minor, status, is_visible
			FROM commerce_products
			WHERE course_id = $1::uuid AND product_type = 'course'
			FOR UPDATE
		`, courseID).Scan(&productID, &accessMode, &priceMinor, &productStatus, &productVisible)
	}
	err = readOffer()
	if errors.Is(err, pgx.ErrNoRows) {
		if editorHasPositivePrice {
			return content.CourseEnrollmentResponse{}, ErrCoursePurchaseRequired
		}
		// Interim compatibility only: retain #404's legacy unpriced path.
		// The final Commerce-only pricing slice must replace this policy.
		// Never update an offer on conflict or trust an inserted/conflicting ID
		// before reading its current access mode, amount, status and visibility.
		_, err = tx.Exec(ctx, `
			INSERT INTO commerce_products (
				code, product_type, name, description, status, access_mode, price_minor, currency, course_id, is_visible
			)
			VALUES ($1, 'course', $2, '', 'active', 'free', 0, 'SAR', $3::uuid, true)
			ON CONFLICT DO NOTHING
		`, "course_"+courseID, title, courseID)
		if err != nil {
			return content.CourseEnrollmentResponse{}, err
		}
		err = readOffer()
		if errors.Is(err, pgx.ErrNoRows) {
			return content.CourseEnrollmentResponse{}, ErrCoursePurchaseRequired
		}
	}
	if err != nil {
		return content.CourseEnrollmentResponse{}, err
	}
	if productStatus != "active" || !productVisible || accessMode != "free" || priceMinor != 0 {
		return content.CourseEnrollmentResponse{}, ErrCoursePurchaseRequired
	}

	// Check if already actively enrolled
	var existingCreatedAt time.Time
	err = tx.QueryRow(ctx, `
		SELECT created_at
		FROM commerce_entitlements
		WHERE user_id = $1::uuid AND product_id = $2::uuid AND status = 'active'
		  AND starts_at <= now()
		  AND (expires_at IS NULL OR expires_at > now())
		LIMIT 1 FOR UPDATE
	`, userID, productID).Scan(&existingCreatedAt)
	if err == nil {
		if err := tx.Commit(ctx); err != nil {
			return content.CourseEnrollmentResponse{}, err
		}
		return content.CourseEnrollmentResponse{
			Success:         true,
			Enrolled:        true,
			AlreadyEnrolled: true,
			CourseID:        courseID,
			EnrolledAt:      existingCreatedAt,
			Message:         "Already enrolled in course",
		}, nil
	}

	if !errors.Is(err, pgx.ErrNoRows) {
		return content.CourseEnrollmentResponse{}, err
	}

	// Insert active entitlement
	var enrolledAt time.Time
	idempotencyKey := "free_enrollment:" + userID + ":" + courseID
	err = tx.QueryRow(ctx, `
		INSERT INTO commerce_entitlements (
			subject_type, user_id, product_id, source_type, source_id, status, starts_at, expires_at, idempotency_key, metadata
		)
		VALUES (
			'user', $1::uuid, $2::uuid, 'free_enrollment', $3, 'active', now(), NULL,
			$4,
			jsonb_build_object('channel', 'direct_free_enrollment')
		)
		ON CONFLICT (idempotency_key) DO NOTHING
		RETURNING created_at
	`, userID, productID, courseID, idempotencyKey).Scan(&enrolledAt)
	// An existing revoked, expired or future enrollment is not authorization
	// to reactivate it. Leave its ledger intact and fail closed.
	if errors.Is(err, pgx.ErrNoRows) {
		return content.CourseEnrollmentResponse{}, contentapp.ErrForbidden
	}
	if err != nil {
		return content.CourseEnrollmentResponse{}, err
	}

	if r.audit != nil {
		if err := r.audit.WriteTx(ctx, tx, operations.AuditEvent{
			ActorUserID:  userID,
			Action:       "course.free_enroll",
			ResourceType: "course",
			ResourceID:   courseID,
		}); err != nil {
			return content.CourseEnrollmentResponse{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return content.CourseEnrollmentResponse{}, err
	}

	return content.CourseEnrollmentResponse{
		Success:         true,
		Enrolled:        true,
		AlreadyEnrolled: false,
		CourseID:        courseID,
		EnrolledAt:      enrolledAt,
		Message:         "Enrolled in course successfully",
	}, nil
}
