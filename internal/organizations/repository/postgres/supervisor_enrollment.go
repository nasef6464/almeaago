package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// School and class archival, scope changes, and quota updates serialize before
// the account writer. The membership lock bounds cumulative unique enrollment.
func lockSupervisorEnrollmentTx(ctx context.Context, tx pgx.Tx, schoolID, actorID, classID string) (string, int, error) {
	var ignored string
	for _, step := range []struct {
		sql  string
		args []any
	}{
		{`SELECT id::text FROM schools WHERE id=$1::uuid AND status='active' FOR SHARE`, []any{schoolID}},
		{`SELECT id::text FROM classes WHERE id=$2::uuid AND school_id=$1::uuid AND status='active' FOR SHARE`, []any{schoolID, classID}},
		{`SELECT u.id::text FROM users u WHERE u.id=$1::uuid AND u.status='active' AND EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='supervisor') FOR UPDATE OF u`, []any{actorID}},
	} {
		if err := tx.QueryRow(ctx, step.sql, step.args...).Scan(&ignored); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return "", 0, org.ErrForbidden
			}
			return "", 0, err
		}
	}
	var membershipID string
	var limit int
	err := tx.QueryRow(ctx, `SELECT id::text,COALESCE(supervisor_add_student_limit,0) FROM school_memberships WHERE school_id=$1::uuid AND user_id=$2::uuid AND role='supervisor' AND status='active' FOR UPDATE`, schoolID, actorID).Scan(&membershipID, &limit)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, org.ErrForbidden
	}
	if err != nil {
		return "", 0, err
	}
	if limit < 1 {
		return "", 0, org.ErrForbidden
	}
	err = tx.QueryRow(ctx, `SELECT ss.id::text FROM school_supervisor_scopes ss WHERE ss.school_id=$1::uuid AND ss.supervisor_user_id=$2::uuid AND ss.status='active' AND (ss.scope_type='school' OR (ss.scope_type='class' AND ss.class_id=$3::uuid)) ORDER BY ss.id LIMIT 1 FOR SHARE`, schoolID, actorID, classID).Scan(&ignored)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, org.ErrForbidden
	}
	if err != nil {
		return "", 0, err
	}
	var allowed bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM school_contracts sc JOIN school_contract_modules scm ON scm.contract_id=sc.id AND scm.module_code='SCHOOL_CORE' AND scm.enabled WHERE sc.school_id=$1::uuid AND sc.status='active' AND (sc.valid_from IS NULL OR sc.valid_from<=now()) AND (sc.valid_until IS NULL OR sc.valid_until>=now()))`, schoolID).Scan(&allowed)
	if err != nil {
		return "", 0, err
	}
	if !allowed {
		return "", 0, org.ErrForbidden
	}
	return membershipID, limit, nil
}

func claimSupervisorEnrollmentTx(ctx context.Context, tx pgx.Tx, schoolID, studentID, membershipID string, limit int) (bool, error) {
	var existing, claimed bool
	var used int
	err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM school_memberships WHERE school_id=$1::uuid AND user_id=$2::uuid AND role='student' AND status='active'), EXISTS(SELECT 1 FROM school_supervisor_enrollment_usage WHERE membership_id=$3::uuid AND student_id=$2::uuid), (SELECT count(*)::int FROM school_supervisor_enrollment_usage WHERE membership_id=$3::uuid)`, schoolID, studentID, membershipID).Scan(&existing, &claimed, &used)
	if err != nil {
		return false, err
	}
	if existing || claimed {
		return false, nil
	}
	if used >= limit {
		return false, org.ErrSupervisorQuota
	}
	return true, nil
}

func (r *Repository) SupervisorEnrollmentQuota(ctx context.Context, schoolID, userID string) (org.SupervisorEnrollmentQuota, error) {
	var quota org.SupervisorEnrollmentQuota
	var allowed bool
	err := r.db.QueryRow(ctx, `SELECT COALESCE(sm.supervisor_add_student_limit,0),
 (SELECT count(*)::int FROM school_supervisor_enrollment_usage WHERE membership_id=sm.id),
 EXISTS(SELECT 1 FROM school_supervisor_scopes ss LEFT JOIN classes c ON c.id=ss.class_id AND c.school_id=sm.school_id AND c.status='active'
 WHERE ss.school_id=sm.school_id AND ss.supervisor_user_id=sm.user_id AND ss.status='active' AND (ss.scope_type='school' OR (ss.scope_type='class' AND c.id IS NOT NULL)))
 AND EXISTS(SELECT 1 FROM school_contracts sc JOIN school_contract_modules scm ON scm.contract_id=sc.id AND scm.module_code='SCHOOL_CORE' AND scm.enabled
 WHERE sc.school_id=sm.school_id AND sc.status='active' AND (sc.valid_from IS NULL OR sc.valid_from<=now()) AND (sc.valid_until IS NULL OR sc.valid_until>=now()))
 FROM school_memberships sm JOIN schools s ON s.id=sm.school_id AND s.status='active' JOIN users u ON u.id=sm.user_id AND u.status='active'
 WHERE sm.school_id=$1::uuid AND sm.user_id=$2::uuid AND sm.role='supervisor' AND sm.status='active'
 AND EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='supervisor')`, schoolID, userID).Scan(&quota.Limit, &quota.Used, &allowed)
	if errors.Is(err, pgx.ErrNoRows) {
		return quota, org.ErrForbidden
	}
	if err != nil {
		return quota, err
	}
	quota.Allowed = allowed && quota.Limit > 0
	quota.Remaining = max(0, quota.Limit-quota.Used)
	return quota, nil
}
