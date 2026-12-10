package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

func (r *Repository) CreateCourse(ctx context.Context, actorUserID string, write content.CourseWrite) (content.Course, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return content.Course{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := r.validateContentRefsTx(ctx, tx, write.PathID, write.SubjectID, write.SkillIDs, []string{write.ThumbnailAssetID}); err != nil {
		return content.Course{}, err
	}
	if err := validateCourseMediaRefsTx(ctx, tx, actorUserID, write.ThumbnailAssetID, write.Presentation); err != nil {
		return content.Course{}, err
	}
	if err := validateOwnerTx(ctx, tx, write.PathID, write.SubjectID, write.OwnerType, write.OwnerUserID, write.OwnerSchoolID, write.AssignedTeacherID); err != nil {
		return content.Course{}, err
	}

	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO courses (
			path_id, subject_id, title, description, instructor_name, duration_minutes, level,
			owner_type, owner_user_id, owner_school_id, created_by, assigned_teacher_id,
			revenue_share_percentage, is_visible, drip_content_enabled, certificate_enabled,
			thumbnail_asset_id, presentation
		)
		VALUES (
			$1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,NULLIF($9,'')::uuid,NULLIF($10,'')::uuid,
			$11::uuid,NULLIF($12,'')::uuid,$13,$14,$15,$16,NULLIF($17,'')::uuid,$18::jsonb
		)
		RETURNING id::text
	`, write.PathID, write.SubjectID, write.Title, write.Description, write.InstructorName, write.DurationMinutes, string(write.Level),
		string(write.OwnerType), write.OwnerUserID, write.OwnerSchoolID, actorUserID, write.AssignedTeacherID,
		write.RevenueSharePercentage, write.IsVisible, write.DripContentEnabled, write.CertificateEnabled,
		write.ThumbnailAssetID, string(write.Presentation)).Scan(&id)
	if err != nil {
		return content.Course{}, mapError(err)
	}
	if err := replaceCourseSkillsTx(ctx, tx, id, write.SkillIDs); err != nil {
		return content.Course{}, err
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{ActorUserID: actorUserID, Action: "content.course.create", ResourceType: "course", ResourceID: id}); err != nil {
		return content.Course{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return content.Course{}, err
	}
	return r.GetCourse(ctx, id)
}

func (r *Repository) UpdateCourse(ctx context.Context, actorUserID, courseID string, expectedRevision int, write content.CourseWrite) (content.Course, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return content.Course{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := r.validateContentRefsTx(ctx, tx, write.PathID, write.SubjectID, write.SkillIDs, []string{write.ThumbnailAssetID}); err != nil {
		return content.Course{}, err
	}
	if err := validateCourseMediaRefsTx(ctx, tx, actorUserID, write.ThumbnailAssetID, write.Presentation); err != nil {
		return content.Course{}, err
	}
	if err := validateOwnerTx(ctx, tx, write.PathID, write.SubjectID, write.OwnerType, write.OwnerUserID, write.OwnerSchoolID, write.AssignedTeacherID); err != nil {
		return content.Course{}, err
	}
	var id string
	err = tx.QueryRow(ctx, `
		UPDATE courses SET
			path_id=$3::uuid, subject_id=$4::uuid, title=$5, description=$6, instructor_name=$7,
			duration_minutes=$8, level=$9, owner_type=$10, owner_user_id=NULLIF($11,'')::uuid,
			owner_school_id=NULLIF($12,'')::uuid, assigned_teacher_id=NULLIF($13,'')::uuid,
			revenue_share_percentage=$14, is_visible=$15, drip_content_enabled=$16,
			certificate_enabled=$17, thumbnail_asset_id=NULLIF($18,'')::uuid, presentation=$19::jsonb,
			revision=revision+1, updated_at=now()
		WHERE id=$1::uuid AND revision=$2 AND workflow_status NOT IN ('approved','archived')
		RETURNING id::text
	`, courseID, expectedRevision, write.PathID, write.SubjectID, write.Title, write.Description, write.InstructorName,
		write.DurationMinutes, string(write.Level), string(write.OwnerType), write.OwnerUserID, write.OwnerSchoolID,
		write.AssignedTeacherID, write.RevenueSharePercentage, write.IsVisible, write.DripContentEnabled,
		write.CertificateEnabled, write.ThumbnailAssetID, string(write.Presentation)).Scan(&id)
	if err != nil {
		return content.Course{}, mapUpdateError(ctx, tx, "courses", courseID, expectedRevision, err)
	}
	if err := replaceCourseSkillsTx(ctx, tx, id, write.SkillIDs); err != nil {
		return content.Course{}, err
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{ActorUserID: actorUserID, Action: "content.course.update", ResourceType: "course", ResourceID: id}); err != nil {
		return content.Course{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return content.Course{}, err
	}
	return r.GetCourse(ctx, id)
}

func (r *Repository) SetCourseWorkflow(ctx context.Context, actorUserID, courseID string, expectedRevision int, status content.WorkflowStatus, reviewerNotes string) (content.Course, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return content.Course{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var id string
	err = tx.QueryRow(ctx, `
		UPDATE courses SET
			workflow_status=$3,
			reviewer_notes=$4,
			approved_by=CASE WHEN $3='approved' THEN $5::uuid ELSE NULL END,
			approved_at=CASE WHEN $3='approved' THEN now() ELSE NULL END,
			is_published=CASE WHEN $3='approved' THEN is_published ELSE false END,
			published_by=CASE WHEN $3='approved' THEN published_by ELSE NULL END,
			published_at=CASE WHEN $3='approved' THEN published_at ELSE NULL END,
			revision=revision+1,
			updated_at=now()
		WHERE id=$1::uuid AND revision=$2
		RETURNING id::text
	`, courseID, expectedRevision, string(status), reviewerNotes, actorUserID).Scan(&id)
	if err != nil {
		return content.Course{}, mapUpdateError(ctx, tx, "courses", courseID, expectedRevision, err)
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID: actorUserID, Action: "content.course.workflow", ResourceType: "course", ResourceID: id,
		Metadata: map[string]any{"status": status},
	}); err != nil {
		return content.Course{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return content.Course{}, err
	}
	return r.GetCourse(ctx, courseID)
}

func (r *Repository) SetCoursePublication(ctx context.Context, actorUserID, courseID string, expectedRevision int, published bool) (content.Course, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return content.Course{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var id string
	err = tx.QueryRow(ctx, `
		UPDATE courses SET
			is_published=$3,
			published_by=CASE WHEN $3 THEN $4::uuid ELSE NULL END,
			published_at=CASE WHEN $3 THEN now() ELSE NULL END,
			revision=revision+1,
			updated_at=now()
		WHERE id=$1::uuid AND revision=$2
		  AND (NOT $3 OR workflow_status='approved')
		RETURNING id::text
	`, courseID, expectedRevision, published, actorUserID).Scan(&id)
	if err != nil {
		return content.Course{}, mapUpdateError(ctx, tx, "courses", courseID, expectedRevision, err)
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID: actorUserID, Action: "content.course.publication", ResourceType: "course", ResourceID: id,
		Metadata: map[string]any{"isPublished": published},
	}); err != nil {
		return content.Course{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return content.Course{}, err
	}
	return r.GetCourse(ctx, courseID)
}

func scanOptionalCourseOffer(productID, code, status, accessMode string, priceMinor int64, currency string, isVisible bool, revision int) *content.CourseOffer {
	if productID == "" {
		return nil
	}
	return &content.CourseOffer{
		ProductID:  productID,
		Code:       code,
		Status:     status,
		AccessMode: accessMode,
		PriceMinor: priceMinor,
		Currency:   currency,
		IsVisible:  isVisible,
		Revision:   revision,
	}
}

func (r *Repository) GetCourse(ctx context.Context, courseID string) (content.Course, error) {
	var row content.Course
	var ownerUserID, ownerSchoolID, createdBy, assignedTeacherID, approvedBy, publishedBy, thumbnailAssetID string
	var presentation []byte
	var offerProductID, offerCode, offerStatus, offerAccessMode, offerCurrency string
	var offerPriceMinor int64
	var offerIsVisible bool
	var offerRevision int
	err := r.db.QueryRow(ctx, `
		SELECT c.id::text,c.path_id::text,c.subject_id::text,c.title,c.description,c.instructor_name,c.duration_minutes,c.level,
			c.owner_type,COALESCE(c.owner_user_id::text,''),COALESCE(c.owner_school_id::text,''),COALESCE(c.created_by::text,''),
			COALESCE(c.assigned_teacher_id::text,''),c.workflow_status,COALESCE(c.approved_by::text,''),c.approved_at,c.reviewer_notes,
			c.revenue_share_percentage,c.is_visible,c.is_published,COALESCE(c.published_by::text,''),c.published_at,
			c.drip_content_enabled,c.certificate_enabled,COALESCE(c.thumbnail_asset_id::text,''),
			c.presentation,c.revision,c.created_at,c.updated_at,
			COALESCE(cp.id::text,''),COALESCE(cp.code,''),COALESCE(cp.status,''),COALESCE(cp.access_mode,''),
			COALESCE(cp.price_minor,0),COALESCE(cp.currency,''),COALESCE(cp.is_visible,false),COALESCE(cp.revision,0)
		FROM courses c
		LEFT JOIN commerce_products cp ON cp.course_id=c.id
		WHERE c.id=$1::uuid
	`, courseID).Scan(&row.ID, &row.PathID, &row.SubjectID, &row.Title, &row.Description, &row.InstructorName,
		&row.DurationMinutes, &row.Level, &row.OwnerType, &ownerUserID, &ownerSchoolID, &createdBy, &assignedTeacherID,
		&row.WorkflowStatus, &approvedBy, &row.ApprovedAt, &row.ReviewerNotes, &row.RevenueSharePercentage, &row.IsVisible,
		&row.IsPublished, &publishedBy, &row.PublishedAt, &row.DripContentEnabled, &row.CertificateEnabled,
		&thumbnailAssetID, &presentation, &row.Revision, &row.CreatedAt, &row.UpdatedAt,
		&offerProductID, &offerCode, &offerStatus, &offerAccessMode, &offerPriceMinor, &offerCurrency, &offerIsVisible, &offerRevision)
	if err != nil {
		return content.Course{}, mapError(err)
	}
	row.OwnerUserID, row.OwnerSchoolID, row.CreatedBy = ownerUserID, ownerSchoolID, createdBy
	row.AssignedTeacherID, row.ApprovedBy, row.PublishedBy, row.ThumbnailAssetID = assignedTeacherID, approvedBy, publishedBy, thumbnailAssetID
	row.Presentation = json.RawMessage(presentation)
	row.CommerceOffer = scanOptionalCourseOffer(offerProductID, offerCode, offerStatus, offerAccessMode, offerPriceMinor, offerCurrency, offerIsVisible, offerRevision)
	row.SkillIDs, err = r.loadIDs(ctx, `SELECT skill_id::text FROM course_skill_links WHERE course_id=$1::uuid ORDER BY skill_id`, courseID)
	if err != nil {
		return content.Course{}, err
	}
	return row, nil
}

func (r *Repository) ListCourses(ctx context.Context, query content.ListQuery) (content.CoursePage, error) {
	where, args := buildListWhere(query, "c")
	args = append(args, query.Limit+1, (query.Page-1)*query.Limit)
	rows, err := r.db.Query(ctx, `
		SELECT c.id::text,c.path_id::text,c.subject_id::text,c.title,c.instructor_name,c.duration_minutes,c.level,
			c.owner_type,COALESCE(c.owner_user_id::text,''),COALESCE(c.owner_school_id::text,''),
			COALESCE(c.assigned_teacher_id::text,''),c.workflow_status,c.is_visible,c.is_published,c.revision,c.updated_at,
			COALESCE(cp.id::text,''),COALESCE(cp.code,''),COALESCE(cp.status,''),COALESCE(cp.access_mode,''),
			COALESCE(cp.price_minor,0),COALESCE(cp.currency,''),COALESCE(cp.is_visible,false),COALESCE(cp.revision,0)
		FROM courses c
		LEFT JOIN commerce_products cp ON cp.course_id=c.id
		WHERE `+where+`
		ORDER BY c.updated_at DESC,c.id DESC
		LIMIT $`+fmt.Sprint(len(args)-1)+` OFFSET $`+fmt.Sprint(len(args)), args...)
	if err != nil {
		return content.CoursePage{}, err
	}
	defer rows.Close()
	items := make([]content.Course, 0, query.Limit+1)
	for rows.Next() {
		var row content.Course
		var offerProductID, offerCode, offerStatus, offerAccessMode, offerCurrency string
		var offerPriceMinor int64
		var offerIsVisible bool
		var offerRevision int
		if err := rows.Scan(&row.ID, &row.PathID, &row.SubjectID, &row.Title, &row.InstructorName, &row.DurationMinutes,
			&row.Level, &row.OwnerType, &row.OwnerUserID, &row.OwnerSchoolID, &row.AssignedTeacherID,
			&row.WorkflowStatus, &row.IsVisible, &row.IsPublished, &row.Revision, &row.UpdatedAt,
			&offerProductID, &offerCode, &offerStatus, &offerAccessMode, &offerPriceMinor, &offerCurrency, &offerIsVisible, &offerRevision); err != nil {
			return content.CoursePage{}, err
		}
		row.CommerceOffer = scanOptionalCourseOffer(offerProductID, offerCode, offerStatus, offerAccessMode, offerPriceMinor, offerCurrency, offerIsVisible, offerRevision)
		items = append(items, row)
	}
	if err := rows.Err(); err != nil {
		return content.CoursePage{}, err
	}
	hasMore := len(items) > query.Limit
	if hasMore {
		items = items[:query.Limit]
	}
	return content.CoursePage{Items: items, Page: query.Page, Limit: query.Limit, HasMore: hasMore}, nil
}

func (r *Repository) CourseReadyForApproval(ctx context.Context, courseID string) (bool, error) {
	var ready bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			FROM courses c
			JOIN course_modules cm ON cm.course_id=c.id
			JOIN course_lessons cl ON cl.module_id=cm.id
			JOIN lessons l ON l.id=cl.lesson_id
			WHERE c.id=$1::uuid
			  AND cm.status='active'
			  AND l.workflow_status='approved' AND l.is_visible=true
			  AND (
				CASE
					WHEN (c.presentation->>'price') ~ '^[0-9]+(\.[0-9]+)?$' THEN (c.presentation->>'price')::numeric
					ELSE 0
				END <= 0
				OR EXISTS (
					SELECT 1
					FROM commerce_products cp
					WHERE cp.course_id=c.id
					  AND cp.product_type='course'
					  AND cp.status='active'
					  AND cp.is_visible=true
					  AND cp.access_mode='paid'
					  AND cp.price_minor > 0
				)
			  )
		)
	`, courseID).Scan(&ready)
	return ready, err
}

func (r *Repository) CourseRevenuePolicy(ctx context.Context, courseID string) (trainerUserID string, revenueSharePercentage *float64, eligible bool, err error) {
	var ownerType content.OwnerType
	var ownerUserID string
	err = r.db.QueryRow(ctx, `
SELECT owner_type,COALESCE(owner_user_id::text,''),revenue_share_percentage
FROM courses
WHERE id=$1::uuid
  AND workflow_status='approved'
  AND is_published=true
  AND is_visible=true
`, courseID).Scan(&ownerType, &ownerUserID, &revenueSharePercentage)
	if err != nil {
		return "", nil, false, mapError(err)
	}
	if ownerType != content.OwnerTeacher || ownerUserID == "" {
		return "", nil, true, nil
	}
	return ownerUserID, revenueSharePercentage, true, nil
}

func validateCourseMediaRefsTx(ctx context.Context, tx pgx.Tx, actorUserID, thumbnailAssetID string, presentation json.RawMessage) error {
	if thumb := strings.TrimSpace(thumbnailAssetID); thumb != "" {
		var ok bool
		err := tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM assets a
				WHERE a.id = $1::uuid
				  AND a.status = 'active'
				  AND a.mime_type IN ('image/jpeg', 'image/png', 'image/webp')
				  AND NOT (
					a.object_key LIKE 'library/documents/%'
					OR a.object_key LIKE 'question-sources/%'
					OR a.object_key LIKE 'courses/documents/%'
					OR a.object_key LIKE 'courses/videos/%'
				  )
				  AND (a.created_by = $2::uuid OR EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = $2::uuid AND ur.role = 'admin'))
			)
		`, thumb, actorUserID).Scan(&ok)
		if err != nil {
			return mapError(err)
		}
		if !ok {
			return content.ErrConflict
		}
	}
	if len(presentation) == 0 {
		return nil
	}
	var parsed struct {
		Files []struct {
			AssetID string `json:"assetId"`
		} `json:"files"`
	}
	if err := json.Unmarshal(presentation, &parsed); err != nil {
		return nil
	}
	for _, f := range parsed.Files {
		assetID := strings.TrimSpace(f.AssetID)
		if assetID == "" {
			continue
		}
		var ok bool
		err := tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM assets a
				WHERE a.id = $1::uuid
				  AND a.status = 'active'
				  AND a.mime_type = 'application/pdf'
				  AND (a.object_key LIKE 'courses/documents/%' OR a.object_key LIKE 'library/documents/%')
				  AND (a.created_by = $2::uuid OR EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = $2::uuid AND ur.role = 'admin'))
			)
		`, assetID, actorUserID).Scan(&ok)
		if err != nil {
			return mapError(err)
		}
		if !ok {
			return content.ErrConflict
		}
	}
	return nil
}
