package postgres

import (
	"context"
	"encoding/json"

	content "github.com/nasef6464/almeaago/internal/content/domain"
)

// The filters and ordering must match the first page in GetLearningSpace.
func (r *Repository) ListLearnerResourcePage(ctx context.Context, pathID, subjectID, kind string, page, limit int) (content.LearnerResourcePage, error) {
	visible, err := r.learningTaxonomyExists(ctx, pathID, subjectID)
	if err != nil {
		return content.LearnerResourcePage{}, err
	}
	if !visible {
		return content.LearnerResourcePage{}, content.ErrNotFound
	}
	out := content.LearnerResourcePage{PathID: pathID, SubjectID: subjectID, Page: page, Courses: []content.LearnerCourseSummary{}, Library: []content.LearnerLibrarySummary{}}
	if kind == "courses" {
		rows, err := r.db.Query(ctx, `SELECT c.id::text,c.title,c.description,c.instructor_name,c.duration_minutes,c.level,
			COALESCE(a.id::text,''),c.drip_content_enabled,c.certificate_enabled,COALESCE(c.presentation, '{}'::jsonb)
			FROM courses c LEFT JOIN assets a ON a.id=c.thumbnail_asset_id AND a.status='active'
			WHERE c.path_id=$1::uuid AND c.subject_id=$2::uuid AND c.workflow_status='approved' AND c.is_published=true AND c.is_visible=true
			ORDER BY c.published_at DESC,c.id DESC LIMIT $3 OFFSET $4`, pathID, subjectID, limit+1, (page-1)*limit)
		if err != nil {
			return content.LearnerResourcePage{}, mapError(err)
		}
		defer rows.Close()
		for rows.Next() {
			var row content.LearnerCourseSummary
			var presentation []byte
			if err := rows.Scan(&row.ID, &row.Title, &row.Description, &row.InstructorName, &row.DurationMinutes, &row.Level, &row.ThumbnailAssetID, &row.DripContentEnabled, &row.CertificateEnabled, &presentation); err != nil {
				return content.LearnerResourcePage{}, err
			}
			row.Presentation = json.RawMessage(presentation)
			out.Courses = append(out.Courses, row)
		}
		if err := rows.Err(); err != nil {
			return content.LearnerResourcePage{}, err
		}
		if len(out.Courses) > limit {
			out.HasMore = true
			out.Courses = out.Courses[:limit]
		}
		return out, nil
	}
	if kind != "library" {
		return content.LearnerResourcePage{}, content.ErrNotFound
	}
	rows, err := r.db.Query(ctx, `SELECT li.id::text,li.title,li.description,li.item_type,(li.is_locked OR COALESCE((SELECT ss.presentation#>'{settings,lockLibraryForNonSubscribers}' = 'true'::jsonb FROM subjects ss WHERE ss.path_id=$1::uuid AND ss.id=$2::uuid),false)),COALESCE(NULLIF(li.external_url, ''), CASE WHEN a.id IS NOT NULL THEN '/api/v1/learning-spaces/library/' || li.id::text || '/download' ELSE '' END, '')
		FROM library_items li
		LEFT JOIN library_item_assets lia ON lia.library_item_id=li.id AND lia.purpose='primary'
		LEFT JOIN assets a ON a.id=lia.asset_id AND a.status='active'
		WHERE li.path_id=$1::uuid AND li.subject_id=$2::uuid AND li.workflow_status='approved' AND li.is_visible=true
		ORDER BY li.updated_at DESC,li.id DESC LIMIT $3 OFFSET $4`, pathID, subjectID, limit+1, (page-1)*limit)
	if err != nil {
		return content.LearnerResourcePage{}, mapError(err)
	}
	defer rows.Close()
	for rows.Next() {
		var row content.LearnerLibrarySummary
		if err := rows.Scan(&row.ID, &row.Title, &row.Description, &row.ItemType, &row.IsLocked, &row.ExternalURL); err != nil {
			return content.LearnerResourcePage{}, err
		}
		out.Library = append(out.Library, row)
	}
	if err := rows.Err(); err != nil {
		return content.LearnerResourcePage{}, err
	}
	if len(out.Library) > limit {
		out.HasMore = true
		out.Library = out.Library[:limit]
	}
	return out, nil
}

func (r *Repository) ListLearnerLibraryByCollection(ctx context.Context, pathID, subjectID, collectionID string, page, limit int) (content.LearnerResourcePage, error) {
	visible, err := r.learningTaxonomyExists(ctx, pathID, subjectID)
	if err != nil {
		return content.LearnerResourcePage{}, err
	}
	if !visible {
		return content.LearnerResourcePage{}, content.ErrNotFound
	}
	out := content.LearnerResourcePage{PathID: pathID, SubjectID: subjectID, Page: page, Courses: []content.LearnerCourseSummary{}, Library: []content.LearnerLibrarySummary{}}
	rows, err := r.db.Query(ctx, `
		SELECT li.id::text,li.title,li.description,li.item_type,(li.is_locked OR COALESCE((SELECT ss.presentation#>'{settings,lockLibraryForNonSubscribers}' = 'true'::jsonb FROM subjects ss WHERE ss.path_id=$1::uuid AND ss.id=$2::uuid),false)),COALESCE(NULLIF(li.external_url, ''), CASE WHEN a.id IS NOT NULL THEN '/api/v1/learning-spaces/library/' || li.id::text || '/download' ELSE '' END, '')
		FROM library_items li
		LEFT JOIN library_item_assets lia ON lia.library_item_id=li.id AND lia.purpose='primary'
		LEFT JOIN assets a ON a.id=lia.asset_id AND a.status='active'
		JOIN library_collection_members lcm ON lcm.library_item_id=li.id AND lcm.path_id=li.path_id AND lcm.subject_id=li.subject_id
		JOIN question_collections qc ON qc.id=lcm.collection_id AND qc.path_id=li.path_id AND qc.subject_id=li.subject_id AND qc.show_library=true AND NOT qc.is_archived
		WHERE li.path_id=$1::uuid AND li.subject_id=$2::uuid AND lcm.collection_id=$3::uuid
		  AND li.workflow_status='approved' AND li.is_visible=true
		ORDER BY lcm.sort_order ASC, li.updated_at DESC, li.id DESC
		LIMIT $4 OFFSET $5
	`, pathID, subjectID, collectionID, limit+1, (page-1)*limit)
	if err != nil {
		return content.LearnerResourcePage{}, mapError(err)
	}
	defer rows.Close()
	for rows.Next() {
		var row content.LearnerLibrarySummary
		if err := rows.Scan(&row.ID, &row.Title, &row.Description, &row.ItemType, &row.IsLocked, &row.ExternalURL); err != nil {
			return content.LearnerResourcePage{}, err
		}
		out.Library = append(out.Library, row)
	}
	if err := rows.Err(); err != nil {
		return content.LearnerResourcePage{}, err
	}
	if len(out.Library) > limit {
		out.HasMore = true
		out.Library = out.Library[:limit]
	}
	return out, nil
}
