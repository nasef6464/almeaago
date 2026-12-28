package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

// authorizeSchoolDeliveryMutationTx protects global definition changes. A
// class-scoped supervisor can author unassigned drafts, but cannot change a
// definition currently delivered to classes or individual learners outside
// their delegation. Keep historical reads and immutable versions independent.
// The parent assessment lock serializes the check with delivery creation and
// activation; the subsequent query sees writes committed before that lock.
func authorizeSchoolDeliveryMutationTx(ctx context.Context, tx pgx.Tx, actor, assessmentID string) error {
	var school string
	err := tx.QueryRow(ctx, `SELECT CASE WHEN owner_type='school' THEN COALESCE(owner_school_id::text,'') ELSE '' END
	  FROM assessments WHERE id=$1::uuid FOR UPDATE`, assessmentID).Scan(&school)
	if err != nil {
		return mapError(err)
	}
	if school == "" {
		return nil
	}
	var allowed bool
	err = tx.QueryRow(ctx, `
	  WITH allowed_classes AS (
	    SELECT c.id FROM classes c
	    WHERE c.school_id=$2::uuid AND c.status='active' AND `+orgpg.SupervisorClassScopeSQL("$1")+`
	  )
	  SELECT EXISTS(
	    SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id
	    WHERE u.id=$1::uuid AND u.status='active'
	      AND (
	        ur.role='admin'
	        OR EXISTS(SELECT 1 FROM schools school WHERE school.id=$2::uuid AND school.status='active' AND (
	          (ur.role='school_admin' AND `+schoolAdminAssessmentScopeSQL("$1::uuid", "$2::uuid")+`)
	          OR (ur.role='supervisor' AND `+supervisorAssessmentScopeSQL("$1::uuid", "$2::uuid", true)+`)
	          OR (ur.role='supervisor' AND `+schoolAssessmentContractActiveSQL("$2::uuid")+`
	            AND EXISTS(SELECT 1 FROM allowed_classes)
	            AND NOT EXISTS(SELECT 1 FROM assessment_assignments aa
	              WHERE aa.assessment_id=$3::uuid AND aa.status='active' AND (
	                aa.school_id IS DISTINCT FROM $2::uuid OR aa.targets_entire_school
	                OR EXISTS(SELECT 1 FROM assessment_assignment_classes ac
	                  WHERE ac.assignment_id=aa.id AND NOT EXISTS(SELECT 1 FROM allowed_classes c WHERE c.id=ac.class_id))
	                OR EXISTS(SELECT 1 FROM assessment_assignment_users au
	                  WHERE au.assignment_id=aa.id AND NOT EXISTS(
	                    SELECT 1 FROM class_memberships cm JOIN allowed_classes c ON c.id=cm.class_id
	                    WHERE cm.user_id=au.user_id AND cm.status='active'))
	              ))
	            AND NOT EXISTS(SELECT 1 FROM assessment_sessions s
	              WHERE s.assessment_id=$3::uuid AND s.status IN ('scheduled','active') AND (
	                s.school_id IS DISTINCT FROM $2::uuid OR s.class_id IS NULL
	                OR NOT EXISTS(SELECT 1 FROM allowed_classes c WHERE c.id=s.class_id)
	              ))
	          )
	        ))
	      )
	  )
	`, actor, school, assessmentID).Scan(&allowed)
	if err != nil {
		return mapError(err)
	}
	if !allowed {
		return assessment.ErrConflict
	}
	return nil
}
