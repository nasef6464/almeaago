package postgres

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

type AdminUserDirectory struct {
	db *pgxpool.Pool
}

func NewAdminUserDirectory(db *pgxpool.Pool) *AdminUserDirectory {
	return &AdminUserDirectory{db: db}
}

func (d *AdminUserDirectory) AdminListUsers(
	ctx context.Context,
	query domain.AdminUserQuery,
) (domain.AdminUserPage, error) {
	where, args := BuildAdminUserWhere(query)

	countSQL := "SELECT count(*)::int FROM users u " + where
	var total int
	if err := d.db.QueryRow(ctx, countSQL, args...).Scan(&total); err != nil {
		return domain.AdminUserPage{}, fmt.Errorf("count admin users: %w", err)
	}

	limitArg := len(args) + 1
	offsetArg := len(args) + 2
	listSQL := adminUserSelect + " " + where + `
		ORDER BY u.created_at DESC, u.id DESC
		LIMIT $` + strconv.Itoa(limitArg) + `
		OFFSET $` + strconv.Itoa(offsetArg)

	listArgs := append(append([]any{}, args...), query.Limit, (query.Page-1)*query.Limit)
	rows, err := d.db.Query(ctx, listSQL, listArgs...)
	if err != nil {
		return domain.AdminUserPage{}, fmt.Errorf("list admin users: %w", err)
	}
	defer rows.Close()

	records := make([]domain.AdminUserRecord, 0, query.Limit)
	for rows.Next() {
		record, err := scanAdminRecord(rows)
		if err != nil {
			return domain.AdminUserPage{}, err
		}
		records = append(records, record)
	}
	if err := rows.Err(); err != nil {
		return domain.AdminUserPage{}, err
	}

	return domain.AdminUserPage{
		Users: records,
		Page:  query.Page,
		Limit: query.Limit,
		Total: total,
	}, nil
}

func (d *AdminUserDirectory) AdminUserByID(
	ctx context.Context,
	userID string,
) (domain.AdminUserRecord, error) {
	row := d.db.QueryRow(
		ctx,
		adminUserSelect+" WHERE u.id = $1::uuid",
		userID,
	)
	record, err := scanAdminRecord(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.AdminUserRecord{}, domain.ErrNotFound
	}
	return record, err
}

const adminUserSelect = `
	SELECT
		u.id::text,
		COALESCE(u.email, ''),
		u.name,
		u.status,
		u.avatar_url,
		COALESCE(u.national_id, ''),
		COALESCE(u.phone, ''),
		(u.email_verified_at IS NOT NULL),
		u.created_at,
		u.updated_at,
		ARRAY(
			SELECT ur.role
			FROM user_roles ur
			WHERE ur.user_id = u.id
			ORDER BY ur.role
		)::text[],
		COALESCE((
			SELECT sm.school_id::text
			FROM school_memberships sm
			WHERE sm.user_id = u.id
			  AND sm.status = 'active'
			ORDER BY sm.updated_at DESC, sm.created_at DESC
			LIMIT 1
		), ''),
		ARRAY(
			SELECT cm.class_id::text
			FROM class_memberships cm
			WHERE cm.user_id = u.id
			  AND cm.status = 'active'
			ORDER BY cm.joined_at DESC
		)::text[],
		ARRAY(
			SELECT ps.student_user_id::text
			FROM parent_student_relationships ps
			WHERE ps.parent_user_id = u.id
			  AND ps.status = 'active'
			ORDER BY ps.created_at DESC
		)::text[],
		ARRAY(
			SELECT cps.path_id::text
			FROM content_trainer_path_scopes cps
			WHERE cps.user_id = u.id
			ORDER BY cps.path_id
		)::text[],
		ARRAY(
			SELECT css.subject_id::text
			FROM content_trainer_subject_scopes css
			WHERE css.user_id = u.id
			ORDER BY css.subject_id
		)::text[]
	FROM users u
`

func BuildAdminUserWhere(query domain.AdminUserQuery) (string, []any) {
	clauses := make([]string, 0, 5)
	args := make([]any, 0, 5)

	isAdmin := hasRole(query.ActorRoles, domain.RoleAdmin)
	if !isAdmin {
		// D2: non-admin directory access is limited to students inside the
		// actor's own assignment/scope. Shared school or class membership
		// alone must never expose other staff, parents or students.
		args = append(args, query.ActorUserID)
		n := strconv.Itoa(len(args))
		branches := []string{"u.id = $" + n + "::uuid"}
		if hasRole(query.ActorRoles, domain.RoleTeacher) {
			branches = append(branches, `EXISTS (
				SELECT 1
				FROM teaching_assignments ta
				JOIN class_memberships target_cm
				  ON target_cm.class_id = ta.class_id
				 AND target_cm.user_id = u.id
				 AND target_cm.status = 'active'
				JOIN user_roles target_role
				  ON target_role.user_id = u.id
				 AND target_role.role = 'student'
				WHERE ta.teacher_id = $`+n+`::uuid
				  AND ta.status = 'active'
			)`)
		}
		if hasRole(query.ActorRoles, domain.RoleSupervisor) {
			branches = append(branches, `EXISTS (
				SELECT 1
				FROM school_supervisor_scopes scope
				JOIN user_roles target_role
				  ON target_role.user_id = u.id
				 AND target_role.role = 'student'
				WHERE scope.supervisor_user_id = $`+n+`::uuid
				  AND scope.status = 'active'
				  AND (
					(scope.scope_type = 'school' AND EXISTS (
						SELECT 1 FROM school_memberships target_sm
						WHERE target_sm.school_id = scope.school_id
						  AND target_sm.user_id = u.id
						  AND target_sm.status = 'active'
					))
					OR (scope.scope_type = 'class' AND EXISTS (
						SELECT 1 FROM class_memberships target_cm
						WHERE target_cm.class_id = scope.class_id
						  AND target_cm.user_id = u.id
						  AND target_cm.status = 'active'
					))
				  )
			)`)
		}
		clauses = append(clauses, "("+strings.Join(branches, " OR ")+")")
	}

	if query.Search != "" {
		args = append(args, "%"+strings.ToLower(query.Search)+"%")
		n := strconv.Itoa(len(args))
		if isAdmin {
			clauses = append(clauses,
				"(lower(u.name) LIKE $"+n+" OR (u.email IS NOT NULL AND lower(u.email) LIKE $"+n+"))",
			)
		} else {
			// Non-admin search must not act as an email lookup oracle.
			clauses = append(clauses, "lower(u.name) LIKE $"+n)
		}
	}
	if query.Role != nil {
		args = append(args, string(*query.Role))
		n := strconv.Itoa(len(args))
		clauses = append(clauses,
			"EXISTS (SELECT 1 FROM user_roles urf WHERE urf.user_id = u.id AND urf.role = $"+n+")",
		)
	}
	if query.Active != nil {
		if *query.Active {
			clauses = append(clauses, "u.status = 'active'")
		} else {
			clauses = append(clauses, "u.status <> 'active'")
		}
	}
	if query.PlatformTrainer != nil {
		expression := `(
			EXISTS (
				SELECT 1 FROM user_roles trainer_role
				WHERE trainer_role.user_id=u.id AND trainer_role.role='teacher'
			)
			AND (
				EXISTS (SELECT 1 FROM content_trainer_path_scopes cps WHERE cps.user_id=u.id)
				OR EXISTS (SELECT 1 FROM content_trainer_subject_scopes css WHERE css.user_id=u.id)
			)
		)`
		if *query.PlatformTrainer {
			clauses = append(clauses, expression)
		} else {
			clauses = append(clauses, "NOT "+expression)
		}
	}

	if len(clauses) == 0 {
		return "", args
	}
	return "WHERE " + strings.Join(clauses, " AND "), args
}

type adminRowScanner interface {
	Scan(dest ...any) error
}

func scanAdminRecord(row adminRowScanner) (domain.AdminUserRecord, error) {
	var record domain.AdminUserRecord
	var roleStrings []string
	err := row.Scan(
		&record.User.ID,
		&record.User.Email,
		&record.User.Name,
		&record.User.Status,
		&record.User.AvatarURL,
		&record.User.NationalID,
		&record.User.Phone,
		&record.User.EmailVerified,
		&record.User.CreatedAt,
		&record.User.UpdatedAt,
		&roleStrings,
		&record.SchoolID,
		&record.ClassIDs,
		&record.LinkedStudentIDs,
		&record.ManagedPathIDs,
		&record.ManagedSubjectIDs,
	)
	if err != nil {
		return domain.AdminUserRecord{}, err
	}

	record.User.Roles = make([]domain.Role, 0, len(roleStrings))
	for _, value := range roleStrings {
		record.User.Roles = append(record.User.Roles, domain.Role(value))
	}
	if record.ClassIDs == nil {
		record.ClassIDs = []string{}
	}
	if record.LinkedStudentIDs == nil {
		record.LinkedStudentIDs = []string{}
	}
	if record.ManagedPathIDs == nil {
		record.ManagedPathIDs = []string{}
	}
	if record.ManagedSubjectIDs == nil {
		record.ManagedSubjectIDs = []string{}
	}
	return record, nil
}

func hasRole(roles []domain.Role, target domain.Role) bool {
	for _, role := range roles {
		if role == target {
			return true
		}
	}
	return false
}
