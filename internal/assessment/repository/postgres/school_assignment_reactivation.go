package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// The caller has locked both the parent assessment and assignment, and
// checked the existing assignment scope. Reactivation is a new delivery
// grant for the assignment's pinned version, never for today's version.
func authorizeSchoolAssignmentReactivation(ctx context.Context, tx pgx.Tx, actor string, roles []identity.Role, aid string, version int, w assessment.AssignmentWrite, wholeSchool bool) error {
	var d assignableDefinition
	var delivers bool
	err := tx.QueryRow(ctx, `
	  SELECT v.version,a.owner_type,COALESCE(a.owner_user_id::text,''),
	    COALESCE(a.owner_school_id::text,''),COALESCE(a.school_draft_school_id::text,''),
	    v.path_id::text,COALESCE(v.subject_id::text,''),v.access_type,v.assessment_kind,
	    a.workflow_status='approved' AND a.is_published AND a.is_visible
	  FROM assessments a JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=$2
	  WHERE a.id=$1::uuid
	`, aid, version).Scan(&d.Version, &d.OwnerType, &d.OwnerUser, &d.OwnerSchool, &d.BoundSchool, &d.Path, &d.Subject, &d.Access, &d.Kind, &delivers)
	if err != nil {
		return mapError(err)
	}
	if d.BoundSchool != "" {
		if !delivers || wholeSchool {
			return assessment.ErrConflict
		}
		if err := authorizeSchoolBoundDefinition(ctx, tx, actor, roles, d, w); err != nil {
			return err
		}
		return validateSchoolBoundAssignmentTargets(ctx, tx, actor, d, w)
	}
	// School-owned private tests use the same school/license boundary and
	// student eligibility as new assignments; ordinary legacy status paths
	// and closing/cancelling are not changed.
	if d.OwnerType != assessment.OwnerSchool || d.Access != assessment.AccessPrivate {
		return nil
	}
	if !delivers || d.OwnerSchool != w.SchoolID || (!wholeSchool && len(w.ClassIDs)+len(w.UserIDs) == 0) {
		return assessment.ErrConflict
	}
	if err := schoolAssessmentPathLicensed(ctx, tx, w.SchoolID, d.Path); err != nil {
		return err
	}
	var valid bool
	err = tx.QueryRow(ctx, `
	  SELECT NOT EXISTS(
	    SELECT 1 FROM unnest($2::uuid[]) AS requested(class_id)
	    WHERE NOT EXISTS(SELECT 1 FROM classes c WHERE c.id=requested.class_id AND c.school_id=$1::uuid AND c.status='active')
	  ) AND NOT EXISTS(
	    SELECT 1 FROM unnest($3::uuid[]) AS requested(user_id)
	    WHERE NOT EXISTS(
	      SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role='student'
	      JOIN school_memberships sm ON sm.user_id=u.id AND sm.school_id=$1::uuid AND sm.role='student' AND sm.status='active'
	      JOIN class_memberships cm ON cm.user_id=u.id AND cm.status='active'
	      JOIN classes c ON c.id=cm.class_id AND c.school_id=sm.school_id AND c.status='active'
	      WHERE u.id=requested.user_id AND u.status='active'
	    )
	  )
	`, w.SchoolID, w.ClassIDs, w.UserIDs).Scan(&valid)
	if err != nil {
		return mapError(err)
	}
	if !valid {
		return assessment.ErrConflict
	}
	return nil
}
