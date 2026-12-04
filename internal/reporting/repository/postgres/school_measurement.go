package postgres

import (
	"context"
	"time"

	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func (r *ReportRepository) SchoolMeasurementCounts(ctx context.Context, actorID string, asOf time.Time) (reporting.SchoolMeasurementCounts, error) {
	var counts reporting.SchoolMeasurementCounts
	var allowed bool
	err := r.db.QueryRow(ctx, `
		WITH administrator AS (
			SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role='admin'
			WHERE u.id=$1 AND u.status='active'
		), open_exams AS (
			SELECT a.id,a.school_id,a.assessment_id,a.assessment_version,a.targets_entire_school,
			       a.opens_at,a.created_at,v.published_at
			FROM assessment_assignments a
			JOIN schools school ON school.id=a.school_id AND school.status='active'
			JOIN assessments e ON e.id=a.assessment_id AND e.owner_type='school' AND e.owner_school_id=a.school_id
			JOIN assessment_versions v ON (v.assessment_id,v.version)=(a.assessment_id,a.assessment_version)
			WHERE EXISTS (SELECT 1 FROM administrator)
			  AND a.status='active' AND a.created_at<=$2
			  AND (a.opens_at IS NULL OR a.opens_at<=$2)
			  AND (a.closes_at IS NULL OR a.closes_at>$2)
			  AND e.workflow_status='approved' AND e.is_published AND e.is_visible
			  AND v.version_status IN ('published','superseded') AND v.published_at<=$2
			  AND (v.assessment_kind='mock' OR v.normal_mode='exam')
		), audience AS MATERIALIZED (
			SELECT exam.*,student.id AS student_id
			FROM open_exams exam
			JOIN school_memberships sm ON sm.school_id=exam.school_id AND sm.status='active' AND sm.role='student'
			JOIN users student ON student.id=sm.user_id AND student.status='active'
			JOIN user_roles ur ON ur.user_id=student.id AND ur.role='student'
			WHERE exam.targets_entire_school
			   OR EXISTS (
			      SELECT 1 FROM assessment_assignment_users au
			      WHERE au.assignment_id=exam.id AND au.user_id=student.id
			   )
			   OR EXISTS (
			      SELECT 1 FROM assessment_assignment_classes ac
			      JOIN classes c ON c.id=ac.class_id AND c.school_id=exam.school_id AND c.status='active'
			      JOIN class_memberships cm ON cm.class_id=c.id AND cm.user_id=student.id AND cm.status='active'
			      WHERE ac.assignment_id=exam.id
			   )
		), measured AS (
			SELECT DISTINCT audience.student_id
			FROM audience
			JOIN assessment_attempts attempt ON
			     (attempt.assignment_id,attempt.assessment_id,attempt.assessment_version,attempt.student_id)=
			     (audience.id,audience.assessment_id,audience.assessment_version,audience.student_id)
			JOIN assessment_results result ON
			     (result.attempt_id,result.assessment_id,result.assessment_version,result.student_id)=
			     (attempt.id,attempt.assessment_id,attempt.assessment_version,attempt.student_id)
			WHERE attempt.status='submitted' AND attempt.session_id IS NULL AND attempt.placement_id IS NULL
			  AND attempt.started_at>=audience.created_at AND attempt.started_at>=audience.published_at
			  AND (audience.opens_at IS NULL OR attempt.started_at>=audience.opens_at)
			  AND attempt.started_at<=attempt.submitted_at AND attempt.submitted_at<=result.finalized_at
			  AND result.finalized_at<=$2
			  AND (result.correct_answers>0 OR result.wrong_answers>0)
		)
		SELECT EXISTS (SELECT 1 FROM administrator),
		       (SELECT count(DISTINCT student_id) FROM audience),
		       (SELECT count(*) FROM measured)
	`, actorID, asOf).Scan(&allowed, &counts.Targeted, &counts.Measured)
	if err != nil {
		return reporting.SchoolMeasurementCounts{}, err
	}
	if !allowed {
		return reporting.SchoolMeasurementCounts{}, reporting.ErrForbidden
	}
	return counts, nil
}
