package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func (r *Repository) canManageAssignment(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, actor string, roles []identity.Role, school, assessmentID string) (bool, error) {
	if has(roles, identity.RoleAdmin) {
		return true, nil
	}
	var ok bool
	e := q.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			FROM assessments a
			JOIN schools s ON s.id = NULLIF($3, '')::uuid AND s.status = 'active'
			WHERE a.id = $1::uuid
			  AND (
				(
				  (
					(a.owner_type = 'teacher' AND (a.owner_user_id = $2::uuid OR a.assigned_teacher_id = $2::uuid))
					OR (a.owner_type = 'school' AND a.owner_school_id = s.id AND a.assigned_teacher_id = $2::uuid)
				  )
				  AND (
					EXISTS(SELECT 1 FROM teaching_assignments ta WHERE ta.school_id = s.id AND ta.teacher_id = $2::uuid AND ta.status = 'active')
					OR EXISTS(SELECT 1 FROM school_supervisor_scopes ss WHERE ss.school_id = s.id AND ss.supervisor_user_id = $2::uuid AND ss.status = 'active')
					OR EXISTS(SELECT 1 FROM school_memberships sm WHERE sm.school_id = s.id AND sm.user_id = $2::uuid AND sm.role = 'supervisor' AND sm.status = 'active')
					OR EXISTS(
						SELECT 1 FROM school_memberships sm
						JOIN school_membership_permissions smp ON smp.membership_id = sm.id
						JOIN school_contracts sc ON sc.school_id = s.id
						JOIN school_contract_modules scm ON scm.contract_id = sc.id
						WHERE sm.school_id = s.id AND sm.user_id = $2::uuid AND sm.role = 'school_admin' AND sm.status = 'active'
						  AND smp.permission = 'SCHOOL_ASSESSMENTS_MANAGE'
						  AND sc.status = 'active'
						  AND (sc.valid_from IS NULL OR sc.valid_from <= now())
						  AND (sc.valid_until IS NULL OR sc.valid_until >= now())
						  AND scm.module_code = 'SCHOOL_ASSESSMENTS' AND scm.enabled = true
					)
				  )
				)
				OR (
				  a.owner_type = 'school'
				  AND a.owner_school_id = s.id
				  AND (
					EXISTS(SELECT 1 FROM school_supervisor_scopes ss WHERE ss.school_id = s.id AND ss.supervisor_user_id = $2::uuid AND ss.status = 'active')
					OR EXISTS(SELECT 1 FROM school_memberships sm WHERE sm.school_id = s.id AND sm.user_id = $2::uuid AND sm.role = 'supervisor' AND sm.status = 'active')
					OR EXISTS(
						SELECT 1 FROM school_memberships sm
						JOIN school_membership_permissions smp ON smp.membership_id = sm.id
						JOIN school_contracts sc ON sc.school_id = s.id
						JOIN school_contract_modules scm ON scm.contract_id = sc.id
						WHERE sm.school_id = s.id AND sm.user_id = $2::uuid AND sm.role = 'school_admin' AND sm.status = 'active'
						  AND smp.permission = 'SCHOOL_ASSESSMENTS_MANAGE'
						  AND sc.status = 'active'
						  AND (sc.valid_from IS NULL OR sc.valid_from <= now())
						  AND (sc.valid_until IS NULL OR sc.valid_until >= now())
						  AND scm.module_code = 'SCHOOL_ASSESSMENTS' AND scm.enabled = true
					)
				  )
				)
			  )
		)
	`, assessmentID, actor, school).Scan(&ok)
	return ok, mapError(e)
}

// assignmentScopeAllows verifies both staff access to the assessment and the
// actor's class scope for every target. School-wide supervisors and school
// admins with the manage permission keep school-wide reach; class-scoped
// supervisors and teachers are limited to their active class scope.
func (r *Repository) assignmentScopeAllows(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, actor string, roles []identity.Role, school, assessmentID string, classIDs, userIDs []string, wholeSchool bool) error {
	ok, err := r.canManageAssignment(ctx, q, actor, roles, school, assessmentID)
	if err != nil {
		return err
	}
	if !ok {
		return assessment.ErrConflict
	}
	if has(roles, identity.RoleAdmin) {
		return nil
	}
	var schoolScope, supervisorMembership, schoolAdmin bool
	var allowed []string
	err = q.QueryRow(ctx, `
		SELECT
		  EXISTS(SELECT 1 FROM school_supervisor_scopes ss WHERE ss.school_id=$1::uuid AND ss.supervisor_user_id=$2::uuid AND ss.status='active' AND ss.scope_type='school'),
		  EXISTS(SELECT 1 FROM school_memberships sm WHERE sm.school_id=$1::uuid AND sm.user_id=$2::uuid AND sm.status='active' AND sm.role='supervisor'),
		  EXISTS(
		    SELECT 1 FROM school_memberships sm
		    JOIN school_membership_permissions smp ON smp.membership_id=sm.id
		    JOIN school_contracts sc ON sc.school_id=sm.school_id
		    JOIN school_contract_modules scm ON scm.contract_id=sc.id
		    WHERE sm.school_id=$1::uuid AND sm.user_id=$2::uuid AND sm.role='school_admin' AND sm.status='active'
		      AND smp.permission='SCHOOL_ASSESSMENTS_MANAGE'
		      AND sc.status='active'
		      AND (sc.valid_from IS NULL OR sc.valid_from<=now())
		      AND (sc.valid_until IS NULL OR sc.valid_until>=now())
		      AND scm.module_code='SCHOOL_ASSESSMENTS' AND scm.enabled=true
		  ),
		  COALESCE(ARRAY(
		    SELECT DISTINCT class_id::text FROM (
		      SELECT ss.class_id FROM school_supervisor_scopes ss WHERE ss.school_id=$1::uuid AND ss.supervisor_user_id=$2::uuid AND ss.status='active' AND ss.scope_type='class'
		      UNION
		      SELECT ta.class_id FROM teaching_assignments ta WHERE ta.school_id=$1::uuid AND ta.teacher_id=$2::uuid AND ta.status='active'
		    ) scope_classes WHERE class_id IS NOT NULL
		  ), ARRAY[]::text[])
	`, school, actor).Scan(&schoolScope, &supervisorMembership, &schoolAdmin, &allowed)
	if err != nil {
		return err
	}
	if schoolScope || supervisorMembership || schoolAdmin {
		return nil
	}
	if wholeSchool {
		return assessment.ErrConflict
	}
	classScope := assessment.NewAssignmentScope(false, allowed)
	if !classScope.AllowsClasses(classIDs) {
		return assessment.ErrConflict
	}
	for _, id := range userIDs {
		var inScope bool
		if err := q.QueryRow(ctx, `
			SELECT EXISTS(
			  SELECT 1 FROM class_memberships cm
			  JOIN classes c ON c.id=cm.class_id
			  WHERE cm.user_id=$1::uuid AND cm.status='active'
			    AND c.school_id=$2::uuid AND c.status='active'
			    AND c.id::text = ANY($3::text[])
			)
		`, id, school, allowed).Scan(&inScope); err != nil {
			return err
		}
		if !inScope {
			return assessment.ErrConflict
		}
	}
	return nil
}

func assignmentTargetIDsFrom(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, assignmentID string) (classIDs, userIDs []string, wholeSchool bool, err error) {
	err = q.QueryRow(ctx, `
		SELECT
		  COALESCE(ARRAY(SELECT class_id::text FROM assessment_assignment_classes WHERE assignment_id=$1::uuid), ARRAY[]::text[]),
		  COALESCE(ARRAY(SELECT user_id::text FROM assessment_assignment_users WHERE assignment_id=$1::uuid), ARRAY[]::text[]),
		  COALESCE((SELECT targets_entire_school FROM assessment_assignments WHERE id=$1::uuid), false)
	`, assignmentID).Scan(&classIDs, &userIDs, &wholeSchool)
	return classIDs, userIDs, wholeSchool, err
}
