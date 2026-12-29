package application

import (
	"context"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// authorization.go contains the shared role and school-scope guards used by the
// organizations use cases.

// School-wide supervisor delegation is visibility/academic oversight, not
// platform account ownership. Only the platform manager edits or archives it.
func (s *Service) requireSchoolManagement(_ context.Context, actor identity.User, _ string) error {
	if actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	return ErrForbidden
}

func (s *Service) requireClassManagement(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) error {
	if actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	if actor.HasRole(identity.RoleSchoolAdmin) {
		allowed, err := s.repo.HasSchoolPermission(ctx, actor.ID, schoolID, permissionSchoolClassesManage)
		if err != nil {
			return err
		}
		if allowed {
			return nil
		}
	}
	return ErrForbidden
}

func canReadOrganizations(actor identity.User) bool {
	return actor.HasRole(identity.RoleAdmin) ||
		actor.HasRole(identity.RoleSupervisor) ||
		actor.HasRole(identity.RoleTeacher) ||
		actor.HasRole(identity.RoleSchoolAdmin)
}

func accessOf(actor identity.User) org.AccessContext {
	return org.AccessContext{
		ActorUserID: actor.ID,
		ActorRoles:  append([]identity.Role(nil), actor.Roles...),
	}
}
