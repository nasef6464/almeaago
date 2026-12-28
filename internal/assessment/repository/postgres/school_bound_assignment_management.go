package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// Shared set-based list and close/cancel predicate. The SQL aliases a and d
// are the assignment and definition; actorExpr is a trusted SQL placeholder.
// Check the assignment's pinned version and every persisted target before
// pagination. No contract/path-license renewal is required to stop delivery.
func schoolBoundAssignmentManagementSQL(actorExpr string) string {
	return `
	  d.school_draft_school_id IS NOT NULL AND d.owner_type='teacher'
	  AND d.owner_user_id=` + actorExpr + ` AND a.school_id=d.school_draft_school_id
	  AND NOT a.targets_entire_school
	  AND EXISTS(
	    SELECT 1 FROM assessment_versions v
	    WHERE v.assessment_id=a.assessment_id AND v.version=a.assessment_version
	      AND v.access_type='private' AND v.assessment_kind='normal'
	      AND EXISTS(
	        WITH allowed_classes AS MATERIALIZED (
	          SELECT DISTINCT ta.class_id ` + activeTeacherSchoolSubjectScopeSQL(actorExpr, "a.school_id", "v.subject_id", "v.path_id") + `
	        )
	        SELECT 1
	        WHERE EXISTS(SELECT 1 FROM allowed_classes)
	          AND (EXISTS(SELECT 1 FROM assessment_assignment_classes ac WHERE ac.assignment_id=a.id)
	               OR EXISTS(SELECT 1 FROM assessment_assignment_users au WHERE au.assignment_id=a.id))
	          AND NOT EXISTS(SELECT 1 FROM assessment_assignment_classes ac WHERE ac.assignment_id=a.id
	            AND NOT EXISTS(SELECT 1 FROM allowed_classes c WHERE c.class_id=ac.class_id))
	          AND NOT EXISTS(SELECT 1 FROM assessment_assignment_users au WHERE au.assignment_id=a.id
	            AND NOT EXISTS(
	              SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role='student'
	              JOIN school_memberships sm ON sm.user_id=u.id AND sm.school_id=a.school_id AND sm.role='student' AND sm.status='active'
	              JOIN class_memberships cm ON cm.user_id=u.id AND cm.status='active'
	              JOIN allowed_classes c ON c.class_id=cm.class_id
	              WHERE u.id=au.user_id AND u.status='active'
	            ))
	      )
	  )`
}

func authorizeSchoolBoundAssignmentStop(ctx context.Context, tx pgx.Tx, actor string, roles []identity.Role, assignmentID string) error {
	if has(roles, identity.RoleAdmin) {
		return nil
	}
	if !has(roles, identity.RoleTeacher) {
		return assessment.ErrConflict
	}
	var allowed bool
	err := tx.QueryRow(ctx, `SELECT EXISTS(
	  SELECT 1 FROM assessment_assignments a JOIN assessments d ON d.id=a.assessment_id
	  WHERE a.id=$1::uuid AND `+schoolBoundAssignmentManagementSQL("$2::uuid")+`
	)`, assignmentID, actor).Scan(&allowed)
	if err != nil {
		return mapError(err)
	}
	if !allowed {
		return assessment.ErrConflict
	}
	return nil
}
