package postgres

import (
	"context"
	"strconv"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func singleClassFilter(classID string) []string {
	if classID == "" {
		return nil
	}
	return []string{classID}
}

func hasMatchingID(ids []string, target string) bool {
	for _, id := range ids {
		if strings.EqualFold(id, target) {
			return true
		}
	}
	return false
}

func (r *ReportRepository) resolveAdminScope(
	ctx context.Context,
	actor identity.User,
	query reporting.Query,
) (reporting.ResolvedScope, error) {
	if query.SchoolID == "" {
		if query.ClassID != "" {
			return reporting.ResolvedScope{}, reporting.ErrForbidden
		}
		ids, total, err := r.samplePlatformStudents(ctx, query.StudentLimit)
		if err != nil {
			return reporting.ResolvedScope{}, err
		}
		return reporting.ResolvedScope{
			Kind: reporting.ScopePlatform, ActorUserID: actor.ID,
			StudentIDs: ids, StudentCount: total, CanDetail: true, CanExport: true,
		}, nil
	}
	ids, total, err := r.sampleSchoolStudents(ctx, query.SchoolID, singleClassFilter(query.ClassID), query.StudentLimit)
	if err != nil {
		return reporting.ResolvedScope{}, err
	}
	return reporting.ResolvedScope{
		Kind: reporting.ScopeSchool, ActorUserID: actor.ID, SchoolID: query.SchoolID, ClassID: query.ClassID,
		StudentIDs: ids, StudentCount: total, CanDetail: true, CanExport: true,
	}, nil
}

func (r *ReportRepository) resolveSchoolAdminScope(
	ctx context.Context,
	actor identity.User,
	query reporting.Query,
) (reporting.ResolvedScope, error) {
	if query.SchoolID == "" {
		return reporting.ResolvedScope{}, reporting.ErrForbidden
	}
	var canAggregate, canDetail, canExport bool
	err := r.db.QueryRow(ctx, `
		SELECT
			EXISTS(
				SELECT 1
				FROM school_memberships sm
				JOIN school_membership_permissions p ON p.membership_id=sm.id
				WHERE sm.school_id=$1::uuid AND sm.user_id=$2::uuid
				  AND sm.role='school_admin' AND sm.status='active'
				  AND p.permission='SCHOOL_REPORTS_AGGREGATE_VIEW'
			),
			EXISTS(
				SELECT 1
				FROM school_memberships sm
				JOIN school_membership_permissions p ON p.membership_id=sm.id
				WHERE sm.school_id=$1::uuid AND sm.user_id=$2::uuid
				  AND sm.role='school_admin' AND sm.status='active'
				  AND p.permission='SCHOOL_REPORTS_DETAILED_VIEW'
			),
			EXISTS(
				SELECT 1
				FROM school_memberships sm
				JOIN school_membership_permissions p ON p.membership_id=sm.id
				WHERE sm.school_id=$1::uuid AND sm.user_id=$2::uuid
				  AND sm.role='school_admin' AND sm.status='active'
				  AND p.permission='SCHOOL_REPORTS_EXPORT'
			)
	`, query.SchoolID, actor.ID).Scan(&canAggregate, &canDetail, &canExport)
	if err != nil {
		return reporting.ResolvedScope{}, err
	}
	if !canAggregate {
		return reporting.ResolvedScope{}, reporting.ErrForbidden
	}
	ids, total, err := r.sampleSchoolStudents(ctx, query.SchoolID, singleClassFilter(query.ClassID), query.StudentLimit)
	if err != nil {
		return reporting.ResolvedScope{}, err
	}
	return reporting.ResolvedScope{
		Kind: reporting.ScopeSchool, ActorUserID: actor.ID, SchoolID: query.SchoolID, ClassID: query.ClassID,
		StudentIDs: ids, StudentCount: total, CanDetail: canDetail, CanExport: canExport,
	}, nil
}

func (r *ReportRepository) resolveSupervisorScope(
	ctx context.Context,
	actor identity.User,
	query reporting.Query,
) (reporting.ResolvedScope, error) {
	if query.SchoolID == "" {
		return reporting.ResolvedScope{}, reporting.ErrForbidden
	}

	var hasSchoolScope bool
	var allowedClassIDs []string
	err := r.db.QueryRow(ctx, `
		SELECT
			COALESCE(bool_or(ss.scope_type = 'school'), false),
			COALESCE(
				array_agg(DISTINCT c.id::text ORDER BY c.id::text)
					FILTER (WHERE ss.scope_type = 'class' AND c.id IS NOT NULL),
				ARRAY[]::text[]
			)
		FROM school_supervisor_scopes ss
		JOIN schools s
		  ON s.id = ss.school_id
		 AND s.status = 'active'
		LEFT JOIN classes c
		  ON c.id = ss.class_id
		 AND c.school_id = ss.school_id
		 AND c.status = 'active'
		WHERE ss.supervisor_user_id = $1::uuid
		  AND ss.school_id = $2::uuid
		  AND ss.status = 'active'
		  AND NOT EXISTS (
			SELECT 1
			FROM school_memberships sm
			WHERE sm.school_id = ss.school_id
			  AND sm.user_id = ss.supervisor_user_id
			  AND sm.role = 'supervisor'
			  AND sm.status <> 'active'
		  )
	`, actor.ID, query.SchoolID).Scan(&hasSchoolScope, &allowedClassIDs)
	if err != nil {
		return reporting.ResolvedScope{}, err
	}

	var targetClassIDs []string
	var restrictToClasses bool
	if query.ClassID != "" {
		if hasSchoolScope {
			var classInSchool bool
			err = r.db.QueryRow(ctx, `
				SELECT EXISTS(
					SELECT 1
					FROM classes c
					JOIN schools s ON s.id = c.school_id AND s.status = 'active'
					WHERE c.id = $1::uuid
					  AND c.school_id = $2::uuid
					  AND c.status = 'active'
				)
			`, query.ClassID, query.SchoolID).Scan(&classInSchool)
			if err != nil {
				return reporting.ResolvedScope{}, err
			}
			if !classInSchool {
				return reporting.ResolvedScope{}, reporting.ErrForbidden
			}
		} else if !hasMatchingID(allowedClassIDs, query.ClassID) {
			return reporting.ResolvedScope{}, reporting.ErrForbidden
		}
		targetClassIDs = []string{query.ClassID}
		restrictToClasses = true
	} else {
		if !hasSchoolScope && len(allowedClassIDs) == 0 {
			return reporting.ResolvedScope{}, reporting.ErrForbidden
		}
		if !hasSchoolScope {
			targetClassIDs = allowedClassIDs
			restrictToClasses = true
		}
	}

	ids, total, err := r.sampleSchoolStudents(ctx, query.SchoolID, targetClassIDs, query.StudentLimit)
	if err != nil {
		return reporting.ResolvedScope{}, err
	}
	return reporting.ResolvedScope{
		Kind:              reporting.ScopeSupervisor,
		ActorUserID:       actor.ID,
		SchoolID:          query.SchoolID,
		ClassID:           query.ClassID,
		AllowedClassIDs:   targetClassIDs,
		RestrictToClasses: restrictToClasses,
		StudentIDs:        ids,
		StudentCount:      total,
		CanDetail:         true,
		CanExport:         false,
	}, nil
}

func (r *ReportRepository) resolveTeacherScope(
	ctx context.Context,
	actor identity.User,
	query reporting.Query,
) (reporting.ResolvedScope, error) {
	if query.SchoolID == "" {
		return reporting.ResolvedScope{}, reporting.ErrForbidden
	}
	var allowed bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			FROM school_memberships sm
			JOIN teaching_assignments ta
			  ON ta.school_id=sm.school_id
			 AND ta.teacher_id=sm.user_id
			 AND ta.status='active'
			WHERE sm.school_id=$1::uuid
			  AND sm.user_id=$2::uuid
			  AND sm.role='teacher'
			  AND sm.status='active'
			  AND ($3='' OR ta.class_id=NULLIF($3,'')::uuid)
			  AND ($4='' OR ta.subject_id IS NULL OR ta.subject_id=NULLIF($4,'')::uuid)
		)
	`, query.SchoolID, actor.ID, query.ClassID, query.SubjectID).Scan(&allowed)
	if err != nil {
		return reporting.ResolvedScope{}, err
	}
	if !allowed {
		return reporting.ResolvedScope{}, reporting.ErrForbidden
	}
	ids, total, err := r.sampleTeacherStudents(ctx, actor.ID, query, query.StudentLimit)
	if err != nil {
		return reporting.ResolvedScope{}, err
	}
	return reporting.ResolvedScope{
		Kind: reporting.ScopeTeacher, ActorUserID: actor.ID, SchoolID: query.SchoolID, ClassID: query.ClassID,
		StudentIDs: ids, StudentCount: total, CanDetail: true, CanExport: false,
	}, nil
}

func (r *ReportRepository) samplePlatformStudents(ctx context.Context, limit int) ([]string, int, error) {
	var total int
	if err := r.db.QueryRow(ctx, `
		SELECT count(*)::int
		FROM users u
		WHERE u.status='active'
		  AND EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='student')
	`).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := r.db.Query(ctx, `
		SELECT u.id::text
		FROM users u
		WHERE u.status='active'
		  AND EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='student')
		ORDER BY u.id
		LIMIT $1
	`, limit)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	ids, err := scanIDs(rows)
	return ids, total, err
}

func (r *ReportRepository) sampleSchoolStudents(
	ctx context.Context,
	schoolID string,
	classIDs []string,
	limit int,
) ([]string, int, error) {
	args := []any{schoolID}
	where := `
		FROM school_memberships sm
		JOIN users u ON u.id=sm.user_id AND u.status='active'
		WHERE sm.school_id=$1::uuid AND sm.role='student' AND sm.status='active'
	`
	if len(classIDs) > 0 {
		args = append(args, classIDs)
		where += ` AND EXISTS(
			SELECT 1 FROM class_memberships cm
			JOIN classes c ON c.id=cm.class_id AND c.school_id=sm.school_id AND c.status='active'
			WHERE cm.user_id=u.id AND cm.class_id=ANY($2::uuid[]) AND cm.status='active'
		)`
	}
	var total int
	if err := r.db.QueryRow(ctx, "SELECT count(DISTINCT u.id)::int "+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	limitParam := len(args) + 1
	listArgs := append(append([]any{}, args...), limit)
	rows, err := r.db.Query(ctx, `
		SELECT DISTINCT u.id::text
	`+where+`
		ORDER BY u.id::text
		LIMIT $`+strconv.Itoa(limitParam), listArgs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	ids, err := scanIDs(rows)
	return ids, total, err
}

func (r *ReportRepository) sampleTeacherStudents(
	ctx context.Context,
	teacherID string,
	query reporting.Query,
	limit int,
) ([]string, int, error) {
	args := []any{teacherID, query.SchoolID}
	where := `
		FROM users u
		WHERE u.status='active'
		  AND EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='student')
		  AND EXISTS(
			SELECT 1
			FROM class_memberships cm
			JOIN classes c ON c.id=cm.class_id AND c.school_id=$2::uuid AND c.status='active'
			JOIN teaching_assignments ta
			  ON ta.school_id=c.school_id
			 AND ta.class_id=c.id
			 AND ta.teacher_id=$1::uuid
			 AND ta.status='active'
			WHERE cm.user_id=u.id AND cm.status='active'
	`
	if query.ClassID != "" {
		args = append(args, query.ClassID)
		where += " AND ta.class_id=$" + strconv.Itoa(len(args)) + "::uuid"
	}
	if query.SubjectID != "" {
		args = append(args, query.SubjectID)
		where += " AND (ta.subject_id IS NULL OR ta.subject_id=$" + strconv.Itoa(len(args)) + "::uuid)"
	}
	where += ")"
	var total int
	if err := r.db.QueryRow(ctx, "SELECT count(*)::int "+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	limitParam := len(args) + 1
	listArgs := append(append([]any{}, args...), limit)
	rows, err := r.db.Query(ctx, "SELECT u.id::text "+where+" ORDER BY u.id LIMIT $"+strconv.Itoa(limitParam), listArgs...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	ids, err := scanIDs(rows)
	return ids, total, err
}

type rowsScanner interface {
	Next() bool
	Scan(...any) error
	Err() error
}

func scanIDs(rows rowsScanner) ([]string, error) {
	out := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}
