package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type assignableDefinition struct {
	Version                    int
	OwnerType                  assessment.OwnerType
	OwnerUser, OwnerSchool     string
	BoundSchool, Path, Subject string
	Access                     assessment.AccessType
	Kind                       assessment.Kind
}

// Lock and resolve the actual published version before evaluating any scope,
// rather than trusting an older draft or client-supplied taxonomy.
func (r *Repository) authorizeAssignmentDefinition(ctx context.Context, tx pgx.Tx, actor string, roles []identity.Role, aid string, w assessment.AssignmentWrite) (assignableDefinition, error) {
	var d assignableDefinition
	err := tx.QueryRow(ctx, `
	  SELECT a.published_version,a.owner_type,COALESCE(a.owner_user_id::text,''),
	    COALESCE(a.owner_school_id::text,''),COALESCE(a.school_draft_school_id::text,''),
	    v.path_id::text,COALESCE(v.subject_id::text,''),v.access_type,v.assessment_kind
	  FROM assessments a JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=a.published_version
	  WHERE a.id=$1::uuid AND a.workflow_status='approved' AND a.is_published AND a.is_visible
	  FOR UPDATE OF a
	`, aid).Scan(&d.Version, &d.OwnerType, &d.OwnerUser, &d.OwnerSchool, &d.BoundSchool, &d.Path, &d.Subject, &d.Access, &d.Kind)
	if err != nil {
		return d, mapError(err)
	}
	if d.BoundSchool != "" {
		return d, authorizeSchoolBoundDefinition(ctx, tx, actor, roles, d, w)
	}
	if d.OwnerType == assessment.OwnerSchool {
		if d.OwnerSchool != w.SchoolID {
			return d, assessment.ErrConflict
		}
		if err = schoolAssessmentPathLicensed(ctx, tx, w.SchoolID, d.Path); err != nil {
			return d, err
		}
	}
	err = r.assignmentScopeAllows(ctx, tx, actor, roles, w.SchoolID, aid, w.ClassIDs, w.UserIDs, false)
	return d, err
}

// Both initial additional assignment and later activation require the same
// immutable owner/school/subject shape and current contract/path entitlement.
func authorizeSchoolBoundDefinition(ctx context.Context, tx pgx.Tx, actor string, roles []identity.Role, d assignableDefinition, w assessment.AssignmentWrite) error {
	if d.OwnerType != assessment.OwnerTeacher || d.OwnerUser != actor || !has(roles, identity.RoleTeacher) ||
		d.BoundSchool != w.SchoolID || d.Access != assessment.AccessPrivate || d.Kind != assessment.KindNormal ||
		d.Subject == "" || len(w.ClassIDs)+len(w.UserIDs) == 0 {
		return assessment.ErrConflict
	}
	return schoolAssessmentPathLicensed(ctx, tx, w.SchoolID, d.Path)
}

// The teacher's support-group request is conditional on the observed class.
// Student rows serialize against the canonical school class-move transaction;
// lock matching membership rows too so changes cannot race the insert.
func lockSupportAssignmentRoster(ctx context.Context, tx pgx.Tx, w assessment.AssignmentWrite) error {
	if len(w.ClassIDs) != 0 || len(w.UserIDs) == 0 || len(w.UserIDs) > 30 {
		return assessment.ErrConflict
	}
	if _, err := tx.Exec(ctx, `SELECT id FROM users WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE`, w.UserIDs); err != nil {
		return mapError(err)
	}
	tag, err := tx.Exec(ctx, `SELECT cm.user_id FROM class_memberships cm
      JOIN classes c ON c.id=cm.class_id
      WHERE cm.class_id=$1::uuid AND cm.user_id=ANY($2::uuid[]) AND cm.status='active'
        AND c.school_id=$3::uuid AND c.status='active'
      ORDER BY cm.user_id FOR SHARE OF cm, c`, w.ExpectedClassID, w.UserIDs, w.SchoolID)
	if err != nil {
		return mapError(err)
	}
	if tag.RowsAffected() != int64(len(w.UserIDs)) {
		return assessment.ErrConflict
	}
	return nil
}

// The exact eligibility CTE is shared by insertion and reactivation so a
// closed assignment cannot regain authority through a more permissive path.
func schoolBoundTargetsCTE() string {
	return `
	  WITH allowed_classes AS MATERIALIZED (
	    SELECT DISTINCT ta.class_id ` + activeTeacherSchoolSubject + `
	  ), eligible_classes AS (
	    SELECT DISTINCT requested.class_id
	    FROM unnest($5::uuid[]) AS requested(class_id)
	    JOIN allowed_classes c ON c.class_id=requested.class_id
	  ), eligible_users AS (
	    SELECT DISTINCT requested.user_id
	    FROM unnest($6::uuid[]) AS requested(user_id)
	    JOIN users u ON u.id=requested.user_id AND u.status='active'
	    WHERE EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='student')
	      AND EXISTS(SELECT 1 FROM school_memberships sm WHERE sm.user_id=u.id AND sm.school_id=$2::uuid
	        AND sm.role='student' AND sm.status='active')
	      AND EXISTS(SELECT 1 FROM class_memberships cm JOIN allowed_classes c ON c.class_id=cm.class_id
	        WHERE cm.user_id=u.id AND cm.status='active'
          AND (NULLIF($7,'') IS NULL OR cm.class_id=NULLIF($7,'')::uuid))
	  )
	`
}

// One statement authorizes and inserts all school-bound targets. The parent
// transaction rolls back even partial insertion on a target-count mismatch.
func insertSchoolBoundAssignmentTargets(ctx context.Context, tx pgx.Tx, actor, assignmentID string, d assignableDefinition, w assessment.AssignmentWrite) error {
	var classes, users int
	err := tx.QueryRow(ctx, schoolBoundTargetsCTE()+`
	  , saved_classes AS (
	    INSERT INTO assessment_assignment_classes(assignment_id,class_id)
	    SELECT $8::uuid,class_id FROM eligible_classes
	    ON CONFLICT DO NOTHING RETURNING 1
	  ), saved_users AS (
	    INSERT INTO assessment_assignment_users(assignment_id,user_id)
	    SELECT $8::uuid,user_id FROM eligible_users
	    ON CONFLICT DO NOTHING RETURNING 1
	  )
	  SELECT (SELECT count(*)::int FROM saved_classes),(SELECT count(*)::int FROM saved_users)
	`, actor, w.SchoolID, d.Subject, d.Path, w.ClassIDs, w.UserIDs, w.ExpectedClassID, assignmentID).Scan(&classes, &users)
	return checkSchoolBoundTargetCounts(err, classes, users, w)
}

func validateSchoolBoundAssignmentTargets(ctx context.Context, tx pgx.Tx, actor string, d assignableDefinition, w assessment.AssignmentWrite) error {
	var classes, users int
	err := tx.QueryRow(ctx, schoolBoundTargetsCTE()+`
	  SELECT (SELECT count(*)::int FROM eligible_classes),(SELECT count(*)::int FROM eligible_users)
	`, actor, w.SchoolID, d.Subject, d.Path, w.ClassIDs, w.UserIDs, w.ExpectedClassID).Scan(&classes, &users)
	return checkSchoolBoundTargetCounts(err, classes, users, w)
}

func checkSchoolBoundTargetCounts(err error, classes, users int, w assessment.AssignmentWrite) error {
	if err != nil {
		return mapError(err)
	}
	if classes != len(w.ClassIDs) || users != len(w.UserIDs) {
		return assessment.ErrConflict
	}
	return nil
}
