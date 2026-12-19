package postgres

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

type ReportRepository struct {
	db directorQueryer
}

func NewReportRepository(db *pgxpool.Pool) *ReportRepository {
	return &ReportRepository{db: db}
}

func reportHasRole(roles []identity.Role, target identity.Role) bool {
	for _, role := range roles {
		if role == target {
			return true
		}
	}
	return false
}

func (r *ReportRepository) ResolveScope(
	ctx context.Context,
	actor identity.User,
	query reporting.Query,
) (reporting.ResolvedScope, error) {
	switch {
	case reportHasRole(actor.Roles, identity.RoleAdmin):
		return r.resolveAdminScope(ctx, actor, query)
	case reportHasRole(actor.Roles, identity.RoleSchoolAdmin):
		return r.resolveSchoolAdminScope(ctx, actor, query)
	case reportHasRole(actor.Roles, identity.RoleSupervisor):
		return r.resolveSupervisorScope(ctx, actor, query)
	case reportHasRole(actor.Roles, identity.RoleTeacher):
		return r.resolveTeacherScope(ctx, actor, query)
	case reportHasRole(actor.Roles, identity.RoleStudent):
		if query.SchoolID != "" || query.ClassID != "" {
			return reporting.ResolvedScope{}, reporting.ErrForbidden
		}
		return reporting.ResolvedScope{
			Kind:         reporting.ScopeStudent,
			ActorUserID:  actor.ID,
			StudentIDs:   []string{actor.ID},
			StudentCount: 1,
			CanDetail:    true,
			CanExport:    true,
		}, nil
	default:
		return reporting.ResolvedScope{}, reporting.ErrForbidden
	}
}
