package postgres

import "context"

// The result's owned direct scope and current pinned revision must remain eligible.
func (r *Repository) DirectResultRetryAvailability(ctx context.Context, student, attemptID string) (bool, bool, error) {
	var available, grant bool
	err := r.db.QueryRow(ctx, `
SELECT EXISTS(
 SELECT 1 FROM assessment_results z JOIN assessment_attempts x ON x.id=z.attempt_id
 JOIN assessments a ON a.id=x.assessment_id JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=a.published_version AND v.version=x.assessment_version
 LEFT JOIN prepared_quiz_distributions d ON d.assessment_id=a.id
 WHERE z.attempt_id=$2::uuid AND z.student_id=$1::uuid AND x.student_id=$1::uuid
 AND x.assignment_id IS NULL AND x.session_id IS NULL AND x.placement_id IS NULL
 AND a.workflow_status='approved' AND a.is_published AND a.is_visible
 AND (NOT COALESCE(d.enabled OR d.was_enabled,false) OR prepared_quiz_is_eligible(a.id,x.student_id,v.version))
 AND (SELECT count(*) FROM assessment_attempts used WHERE used.assessment_id=a.id AND used.assessment_version=v.version AND used.student_id=x.student_id AND used.assignment_id IS NULL AND used.session_id IS NULL AND used.placement_id IS NULL)<v.max_attempts
), EXISTS(
 SELECT 1 FROM assessment_attempts x JOIN assessments a ON a.id=x.assessment_id
 JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=a.published_version
 JOIN prepared_quiz_distributions d ON d.assessment_id=a.id AND d.enabled AND d.audience_type='targeted'
 JOIN prepared_quiz_target_users tu ON tu.assessment_id=a.id AND tu.user_id=$1::uuid
 WHERE x.id=$2::uuid AND x.student_id=$1::uuid AND a.owner_type='platform' AND v.access_type='private'
 AND NOT EXISTS(SELECT 1 FROM assessment_learning_placements p WHERE p.assessment_id=a.id)
 AND prepared_quiz_is_eligible(a.id,x.student_id,v.version))`, student, attemptID).Scan(&available, &grant)
	return available, grant, err
}
