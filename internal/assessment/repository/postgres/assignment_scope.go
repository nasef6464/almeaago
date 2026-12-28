package postgres

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// activeTeacherAssessmentAssignmentsSQL projects only current class authority.
// Membership revocation, class archive, and inactive accounts must not leave
// stale teaching_assignments as permission. Caller uses trusted SQL expressions.
func activeTeacherAssessmentAssignmentsSQL(userExpr, schoolExpr string) string {
	return fmt.Sprintf(`SELECT ta.class_id FROM teaching_assignments ta
		JOIN school_memberships sm ON sm.school_id=ta.school_id AND sm.user_id=ta.teacher_id
		  AND sm.role='teacher' AND sm.status='active'
		JOIN classes c ON c.id=ta.class_id AND c.school_id=ta.school_id AND c.status='active'
		JOIN users u ON u.id=ta.teacher_id AND u.status='active'
		JOIN user_roles ur ON ur.user_id=u.id AND ur.role='teacher'
		WHERE ta.school_id=%[2]s AND ta.teacher_id=%[1]s AND ta.status='active'`, userExpr, schoolExpr)
}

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
			  AND `+schoolAssessmentContractActiveSQL("s.id")+`
			  AND (
				(
				  (
					(a.owner_type = 'teacher' AND (a.owner_user_id = $2::uuid OR a.assigned_teacher_id = $2::uuid))
					OR (a.owner_type = 'school' AND a.owner_school_id = s.id AND a.assigned_teacher_id = $2::uuid)
				  )
				  AND (
					EXISTS(`+activeTeacherAssessmentAssignmentsSQL("$2::uuid", "s.id")+`)
					OR `+canManageSchoolScopeSQL("$2::uuid", "s.id")+`
				  )
				)
				OR (
				  a.owner_type = 'school'
				  AND a.owner_school_id = s.id
				  AND (
					`+canManageSchoolScopeSQL("$2::uuid", "s.id")+`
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
	var schoolScope, schoolAdmin bool
	var allowed []string
	err = q.QueryRow(ctx, `
		SELECT
		  `+supervisorAssessmentScopeSQL("$2::uuid", "$1::uuid", true)+`,
		  `+schoolAdminAssessmentScopeSQL("$2::uuid", "$1::uuid")+`,
		  COALESCE(ARRAY(
		    SELECT DISTINCT class_id::text FROM (
		      SELECT ss.class_id FROM school_supervisor_scopes ss
		      JOIN school_memberships sm ON sm.school_id=ss.school_id AND sm.user_id=ss.supervisor_user_id
		       AND sm.role='supervisor' AND sm.status='active'
		      JOIN classes c ON c.id=ss.class_id AND c.school_id=ss.school_id AND c.status='active'
		      WHERE ss.school_id=$1::uuid AND ss.supervisor_user_id=$2::uuid AND ss.status='active' AND ss.scope_type='class'
		      UNION
		      `+activeTeacherAssessmentAssignmentsSQL("$2::uuid", "$1::uuid")+`
		    ) scope_classes WHERE class_id IS NOT NULL
		  ), ARRAY[]::text[])
	`, school, actor).Scan(&schoolScope, &schoolAdmin, &allowed)
	if err != nil {
		return err
	}
	if schoolScope || schoolAdmin {
		return nil
	}
	if wholeSchool {
		return assessment.ErrConflict
	}
	classScope := assessment.NewAssignmentScope(false, allowed)
	if !classScope.AllowsClasses(classIDs) {
		return assessment.ErrConflict
	}
	if len(userIDs) > 0 {
		uniqueUsers := make(map[string]struct{}, len(userIDs))
		for _, id := range userIDs {
			uniqueUsers[id] = struct{}{}
		}
		var matched int
		if err := q.QueryRow(ctx, `
			SELECT count(DISTINCT cm.user_id)::int
			FROM class_memberships cm
			JOIN classes c ON c.id=cm.class_id
			WHERE cm.user_id = ANY($1::uuid[]) AND cm.status='active'
			  AND c.school_id=$2::uuid AND c.status='active'
			  AND c.id = ANY($3::uuid[])
		`, userIDs, school, allowed).Scan(&matched); err != nil {
			return err
		}
		if matched != len(uniqueUsers) {
			return assessment.ErrConflict
		}
	}
	return nil
}

// assignmentTargetsFor loads target IDs for a page of assignments in one
// round trip instead of issuing target lookups per assignment.
type assignmentTargets struct {
	classIDs    []string
	userIDs     []string
	wholeSchool bool
}

func assignmentTargetsFor(ctx context.Context, q interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, ids []string) (map[string]assignmentTargets, error) {
	out := make(map[string]assignmentTargets, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := q.Query(ctx, `
		SELECT a.id::text,
		  COALESCE(ARRAY(SELECT class_id::text FROM assessment_assignment_classes WHERE assignment_id=a.id ORDER BY class_id), ARRAY[]::text[]),
		  COALESCE(ARRAY(SELECT user_id::text FROM assessment_assignment_users WHERE assignment_id=a.id ORDER BY user_id), ARRAY[]::text[]),
		  COALESCE(a.targets_entire_school, false)
		FROM assessment_assignments a
		WHERE a.id = ANY($1::uuid[])
	`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var item assignmentTargets
		if err := rows.Scan(&id, &item.classIDs, &item.userIDs, &item.wholeSchool); err != nil {
			return nil, err
		}
		out[id] = item
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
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
