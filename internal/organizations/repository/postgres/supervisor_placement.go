package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

func (r *Repository) ListSupervisorPlacements(ctx context.Context, schoolID string, page, limit int) (org.SupervisorPlacementPage, error) {
	out := org.SupervisorPlacementPage{Supervisors: []org.SupervisorPlacement{}, Page: page, Limit: limit}
	var active bool
	if err := r.db.QueryRow(ctx, `SELECT status='active' FROM schools WHERE id=$1::uuid`, schoolID).Scan(&active); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return out, org.ErrNotFound
		}
		return out, err
	}
	if !active {
		return out, org.ErrForbidden
	}
	where := ` FROM school_memberships sm JOIN users u ON u.id=sm.user_id WHERE sm.school_id=$1::uuid AND sm.role='supervisor' AND sm.status='active'`
	if err := r.db.QueryRow(ctx, "SELECT count(*)::int"+where, schoolID).Scan(&out.Total); err != nil {
		return out, err
	}
	rows, err := r.db.Query(ctx, `
 SELECT u.id::text,u.name,COALESCE(u.email,''),EXISTS(
 SELECT 1 FROM school_supervisor_scopes ss WHERE ss.school_id=sm.school_id AND ss.supervisor_user_id=u.id AND ss.scope_type='school' AND ss.status='active'),
 ARRAY(SELECT DISTINCT c.id::text FROM school_supervisor_scopes ss JOIN classes c ON c.id=ss.class_id AND c.school_id=sm.school_id AND c.status='active'
 WHERE ss.school_id=sm.school_id AND ss.supervisor_user_id=u.id AND ss.scope_type='class' AND ss.status='active' ORDER BY c.id::text),COALESCE(sm.supervisor_add_student_limit,0),(SELECT count(*)::int FROM school_supervisor_enrollment_usage WHERE membership_id=sm.id)
 `+where+` ORDER BY lower(u.name),u.id LIMIT $2 OFFSET $3`, schoolID, limit, (page-1)*limit)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var item org.SupervisorPlacement
		var entire bool
		if err := rows.Scan(&item.UserID, &item.Name, &item.Email, &entire, &item.ClassIDs, &item.EnrollmentLimit, &item.EnrollmentUsed); err != nil {
			return out, err
		}
		if item.ClassIDs == nil {
			item.ClassIDs = []string{}
		}
		item.Scope = "none"
		if entire {
			item.Scope = "school"
			item.ClassIDs = []string{}
		} else if len(item.ClassIDs) > 0 {
			item.Scope = "classes"
		}
		out.Supervisors = append(out.Supervisors, item)
	}
	return out, rows.Err()
}

func (r *Repository) SetSupervisorPlacement(ctx context.Context, actorID, schoolID, userID string, input org.SupervisorPlacementWrite) (org.SupervisorPlacement, error) {
	out := org.SupervisorPlacement{UserID: userID, Scope: input.Scope, ClassIDs: append([]string{}, input.ClassIDs...)}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	var school string
	if err = tx.QueryRow(ctx, `SELECT id::text FROM schools WHERE id=$1::uuid AND status='active' FOR SHARE`, schoolID).Scan(&school); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return out, org.ErrNotFound
		}
		return out, err
	}
	// Lock class rows before the account/membership for consistent archival order.
	if len(input.ClassIDs) > 0 {
		var count int
		if err = tx.QueryRow(ctx, `SELECT count(*)::int FROM (SELECT id FROM classes WHERE school_id=$1::uuid AND id::text=ANY($2::text[]) AND status='active' ORDER BY id FOR SHARE) locked`, schoolID, input.ClassIDs).Scan(&count); err != nil {
			return out, err
		}
		if count != len(input.ClassIDs) {
			return out, org.ErrNotFound
		}
	}
	var active, role bool
	if err = tx.QueryRow(ctx, `SELECT u.name,COALESCE(u.email,''),u.status='active',EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='supervisor') FROM users u WHERE u.id=$1::uuid FOR UPDATE OF u`, userID).Scan(&out.Name, &out.Email, &active, &role); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return out, org.ErrNotFound
		}
		return out, err
	}
	if input.Scope != "none" && (!active || !role) {
		return out, org.ErrConflict
	}
	if _, err = tx.Exec(ctx, `UPDATE school_supervisor_scopes SET status='revoked',updated_at=now() WHERE school_id=$1::uuid AND supervisor_user_id=$2::uuid AND status='active'`, schoolID, userID); err != nil {
		return out, err
	}
	if input.Scope == "none" {
		if _, err = tx.Exec(ctx, `UPDATE school_memberships SET status='revoked',updated_at=now() WHERE school_id=$1::uuid AND user_id=$2::uuid AND role='supervisor' AND status<>'revoked'`, schoolID, userID); err != nil {
			return out, err
		}
	} else {
		if _, err = tx.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'supervisor','active') ON CONFLICT(school_id,user_id,role) DO UPDATE SET status='active',updated_at=now()`, schoolID, userID); err != nil {
			return out, err
		}
		if input.Scope == "school" {
			if _, err = tx.Exec(ctx, `INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1::uuid,$2::uuid,'school',NULL,'active')`, schoolID, userID); err != nil {
				return out, err
			}
		} else {
			if _, err = tx.Exec(ctx, `INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status)
   SELECT $1::uuid,$2::uuid,'class',id,'active' FROM classes WHERE school_id=$1::uuid AND id::text=ANY($3::text[]) AND status='active'`, schoolID, userID, input.ClassIDs); err != nil {
				return out, err
			}
		}
	}
	if input.Scope != "none" {
		var membershipID string
		if err = tx.QueryRow(ctx, `SELECT id::text,COALESCE(supervisor_add_student_limit,0) FROM school_memberships WHERE school_id=$1::uuid AND user_id=$2::uuid AND role='supervisor' AND status='active' FOR UPDATE`, schoolID, userID).Scan(&membershipID, &out.EnrollmentLimit); err != nil {
			return out, err
		}
		if err = tx.QueryRow(ctx, `SELECT count(*)::int FROM school_supervisor_enrollment_usage WHERE membership_id=$1::uuid`, membershipID).Scan(&out.EnrollmentUsed); err != nil {
			return out, err
		}
		if input.EnrollmentLimit != nil {
			if *input.EnrollmentLimit > 0 && *input.EnrollmentLimit < out.EnrollmentUsed {
				return out, org.ErrSupervisorQuota
			}
			if _, err = tx.Exec(ctx, `UPDATE school_memberships SET supervisor_add_student_limit=NULLIF($2,0) WHERE id=$1::uuid`, membershipID, *input.EnrollmentLimit); err != nil {
				return out, err
			}
			out.EnrollmentLimit = *input.EnrollmentLimit
		}
	}
	if err = r.writeAudit(ctx, tx, operations.AuditEvent{ActorUserID: actorID, Action: "organizations.supervisor.placement", ResourceType: "school", ResourceID: schoolID, Metadata: map[string]any{"userId": userID, "scope": input.Scope, "classIds": input.ClassIDs, "enrollmentLimit": out.EnrollmentLimit, "enrollmentUsed": out.EnrollmentUsed}}); err != nil {
		return out, err
	}
	return out, tx.Commit(ctx)
}
