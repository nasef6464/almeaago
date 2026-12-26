package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"

	content "github.com/nasef6464/almeaago/internal/content/domain"
)

// Scope changes serialize with all course composition/placement/Commerce target
// writers on the course row, before inspecting references. Ordinary metadata
// updates preserve their existing workflow and optimistic revision behavior.
func lockCourseScopeUpdateTx(ctx context.Context, tx pgx.Tx, id string, expected int, pathID, subjectID string) error {
	var revision int
	var sameScope, isPublished bool
	var status content.WorkflowStatus
	if err := tx.QueryRow(ctx, `SELECT revision, path_id=$2::uuid AND subject_id=$3::uuid, workflow_status, is_published FROM courses WHERE id=$1::uuid FOR UPDATE`, id, pathID, subjectID).Scan(&revision, &sameScope, &status, &isPublished); err != nil {
		return mapError(err)
	}
	if revision != expected {
		return content.ErrVersionConflict
	}
	if sameScope {
		return nil
	}
	if status != content.WorkflowDraft || isPublished {
		return content.ErrScopeLocked
	}
	// An empty draft may change classification; never retarget a course with
	// authoring, commerce, or historical learner evidence. An approval/publication
	// audit also protects previously published legacy courses that were reopened.
	var referenced bool
	if err := tx.QueryRow(ctx, `SELECT
		EXISTS (SELECT 1 FROM course_modules WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM course_assets WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM assessment_learning_placements WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM commerce_products WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM commerce_package_items WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM study_plan_courses WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM study_plan_items WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM lesson_progress WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM lesson_interactive_answers WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM lesson_checkpoint_results WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM lesson_discussion_messages WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM course_qa_questions WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM course_certificates WHERE course_id=$1::uuid) OR
		EXISTS (SELECT 1 FROM audit_logs WHERE resource_type='course' AND resource_id=($1::uuid)::text AND status='success' AND ((action='content.course.workflow' AND metadata->>'status'='approved') OR (action='content.course.publication' AND metadata->>'isPublished'='true')))`, id).Scan(&referenced); err != nil {
		return err
	}
	if referenced {
		return content.ErrScopeLocked
	}
	return nil
}

// The lesson side of the invariant uses the same lesson row lock that placement
// writers hold before checking taxonomy. A lesson's content can still be edited
// within its existing scope; the course relationship cannot be invalidated.
func lockLessonScopeUpdateTx(ctx context.Context, tx pgx.Tx, id string, expected int, pathID, subjectID string) (string, error) {
	var revision int
	var sameScope bool
	var previousBody string
	if err := tx.QueryRow(ctx, `SELECT revision,path_id=$2::uuid AND subject_id=$3::uuid,content_text FROM lessons WHERE id=$1::uuid FOR UPDATE`, id, pathID, subjectID).Scan(&revision, &sameScope, &previousBody); err != nil {
		return "", mapError(err)
	}
	if revision != expected {
		return "", content.ErrVersionConflict
	}
	if !sameScope {
		var referenced bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM course_lessons WHERE lesson_id=$1::uuid) OR EXISTS (SELECT 1 FROM assessment_learning_placements WHERE lesson_id=$1::uuid AND course_id IS NOT NULL)`, id).Scan(&referenced); err != nil {
			return "", err
		}
		if referenced {
			return "", content.ErrScopeLocked
		}
	}
	return previousBody, nil
}
