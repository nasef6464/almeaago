package postgres

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// Course classification and lifecycle can change after the application-level
// Content check. Lock the course before the assessment definition and repeat
// the target check inside the write transaction.
func lockCoursePlacementTargetTx(ctx context.Context, tx pgx.Tx, assessmentID string, w assessment.PlacementWrite) error {
	if w.Slot != assessment.PlacementCourse {
		if w.CourseGuard != nil {
			return assessment.ErrConflict
		}
		return nil
	}
	if !validCoursePlacementGuard(w.CourseGuard) || !strings.EqualFold(w.CourseGuard.CourseID, w.CourseID) || !strings.EqualFold(w.CourseGuard.AssessmentID, assessmentID) {
		return assessment.ErrConflict
	}
	var eligible bool
	err := tx.QueryRow(ctx, `SELECT path_id=$2::uuid AND subject_id=$3::uuid AND workflow_status='approved' AND is_published AND is_visible AND revision=$4 FROM courses WHERE id=$1::uuid FOR UPDATE`, w.CourseID, w.PathID, w.SubjectID, w.CourseGuard.CourseRevision).Scan(&eligible)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !eligible) {
		return assessment.ErrConflict
	}
	if err != nil {
		return mapError(err)
	}
	if w.LessonID == "" {
		return nil
	}
	// The course lock excludes module writers. The lesson lock also excludes
	// a concurrent lesson scope mutation from invalidating this relationship.
	var lessonID string
	err = tx.QueryRow(ctx, `SELECT l.id::text FROM lessons l WHERE l.id=$1::uuid AND l.path_id=$2::uuid AND l.subject_id=$3::uuid AND l.workflow_status='approved' AND l.is_visible AND EXISTS(SELECT 1 FROM course_lessons cl JOIN course_modules cm ON cm.id=cl.module_id WHERE cl.lesson_id=l.id AND cm.course_id=$4::uuid AND cm.status='active') FOR SHARE`, w.LessonID, w.PathID, w.SubjectID, w.CourseID).Scan(&lessonID)
	if errors.Is(err, pgx.ErrNoRows) {
		return assessment.ErrConflict
	}
	return mapError(err)
}

func validCoursePlacementGuard(g *assessment.CoursePlacementGuard) bool {
	return g != nil && g.CourseID != "" && g.AssessmentID != "" && g.CourseRevision > 0 && g.AssessmentRevision > 0
}

// Re-check both immutable authorization snapshots under the same lock ordering
// as course placement creation. A course owner change increments its revision;
// a simultaneous assessment owner or school-draft change also invalidates auth.
func lockExistingCoursePlacementTx(ctx context.Context, tx pgx.Tx, placementID string, guard *assessment.CoursePlacementGuard, visible bool) error {
	if guard == nil {
		var slot assessment.PlacementSlot
		if err := tx.QueryRow(ctx, `SELECT slot FROM assessment_learning_placements WHERE id=$1::uuid FOR UPDATE`, placementID).Scan(&slot); err != nil {
			return mapError(err)
		}
		if slot == assessment.PlacementCourse {
			return assessment.ErrConflict
		}
		return nil
	}
	if !validCoursePlacementGuard(guard) {
		return assessment.ErrConflict
	}
	var revision int
	if err := tx.QueryRow(ctx, `SELECT revision FROM courses WHERE id=$1::uuid FOR UPDATE`, guard.CourseID).Scan(&revision); err != nil {
		return mapError(err)
	}
	if revision != guard.CourseRevision {
		return assessment.ErrVersionConflict
	}
	var school bool
	var publishedVersion *int
	if err := tx.QueryRow(ctx, `SELECT revision,published_version,owner_type='school' OR school_draft_school_id IS NOT NULL FROM assessments WHERE id=$1::uuid FOR UPDATE`, guard.AssessmentID).Scan(&revision, &publishedVersion, &school); err != nil {
		return mapError(err)
	}
	if revision != guard.AssessmentRevision {
		return assessment.ErrVersionConflict
	}
	if visible && school {
		return assessment.ErrCoursePlacementSchoolScope
	}
	var matched bool
	var placementVersion int
	err := tx.QueryRow(ctx, `SELECT assessment_version,slot='course' AND course_id=$2::uuid AND assessment_id=$3::uuid FROM assessment_learning_placements WHERE id=$1::uuid FOR UPDATE`, placementID, guard.CourseID, guard.AssessmentID).Scan(&placementVersion, &matched)
	if err != nil {
		return mapError(err)
	}
	if !matched {
		return assessment.ErrConflict
	}
	if visible && (publishedVersion == nil || *publishedVersion != placementVersion) {
		return assessment.ErrVersionConflict
	}
	return nil
}
