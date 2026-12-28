package postgres

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

func (r *Repository) CanManageSchool(ctx context.Context, userID, schoolID string) (bool, error) {
	return canManageSchoolScope(ctx, r.db, userID, schoolID)
}

func canManageSchoolScope(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, userID, schoolID string) (bool, error) {
	var ok bool
	query := fmt.Sprintf(`SELECT EXISTS(SELECT 1 FROM schools s WHERE s.id=$2::uuid AND s.status='active' AND %s)`, canManageSchoolScopeSQL("$1::uuid", "s.id"))
	err := q.QueryRow(ctx, query, userID, schoolID).Scan(&ok)
	return ok, mapError(err)
}

// canManageSchoolScopeSQL is the single source for the school-assessment
// management predicate used by school checks and staff placement lists.
func canManageSchoolScopeSQL(userID, schoolExpr string) string {
	return "(" + schoolAdminAssessmentScopeSQL(userID, schoolExpr) + " OR " + supervisorAssessmentScopeSQL(userID, schoolExpr, false) + ")"
}

// schoolAssessmentContractActiveSQL is the school product gate for management
// roles and teacher school assignments. Personal teacher assessments and
// historical learner attempts do not use it. SQL expressions are internal,
// never raw request input.
func schoolAssessmentContractActiveSQL(schoolExpr string) string {
	return fmt.Sprintf(`EXISTS(
		SELECT 1 FROM school_contracts sc
		JOIN school_contract_modules scm ON scm.contract_id=sc.id
		  AND scm.module_code='SCHOOL_ASSESSMENTS' AND scm.enabled
		WHERE sc.school_id=%s AND sc.status='active'
		  AND (sc.valid_from IS NULL OR sc.valid_from<=now())
		  AND (sc.valid_until IS NULL OR sc.valid_until>=now())
	)`, schoolExpr)
}

func schoolAdminAssessmentScopeSQL(userID, schoolExpr string) string {
	return fmt.Sprintf(`(EXISTS(
		SELECT 1 FROM school_memberships sm
		JOIN school_membership_permissions smp ON smp.membership_id = sm.id
		WHERE sm.user_id = %[1]s AND sm.school_id = %[2]s AND sm.role = 'school_admin' AND sm.status = 'active'
		  AND smp.permission = 'SCHOOL_ASSESSMENTS_MANAGE'
	) AND %[3]s)`, userID, schoolExpr, schoolAssessmentContractActiveSQL(schoolExpr))
}

// Membership confirms current authority; only an active delegation supplies scope.
// Parameters are trusted SQL placeholders/column expressions, never raw request values.
func supervisorAssessmentScopeSQL(userID, schoolExpr string, schoolWide bool) string {
	delegation := `ss.scope_type = 'school'`
	if !schoolWide {
		delegation = `(` + delegation + ` OR (ss.scope_type = 'class' AND EXISTS(
			SELECT 1 FROM classes c WHERE c.id=ss.class_id AND c.school_id=ss.school_id AND c.status='active'
		)))`
	}
	return fmt.Sprintf(`(EXISTS(
		SELECT 1 FROM school_supervisor_scopes ss
		JOIN school_memberships sm ON sm.school_id=ss.school_id AND sm.user_id=ss.supervisor_user_id
		 AND sm.role='supervisor' AND sm.status='active'
		WHERE ss.supervisor_user_id=%[1]s AND ss.school_id=%[2]s AND ss.status='active' AND %[3]s
	) AND %[4]s)`, userID, schoolExpr, delegation, schoolAssessmentContractActiveSQL(schoolExpr))
}
