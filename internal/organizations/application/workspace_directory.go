package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// workspace_directory.go exposes the actor-scoped organization directory reads:
// school contexts, parent authority lookups, and the teacher workspace.

func (s *Service) SchoolContexts(
	ctx context.Context,
	actor identity.User,
) ([]org.SchoolContext, error) {
	if strings.TrimSpace(actor.ID) == "" {
		return nil, ErrForbidden
	}
	return s.repo.SchoolContexts(ctx, actor.ID)
}

func (s *Service) ParentAuthority(
	ctx context.Context,
	actor identity.User,
) (org.ParentAuthority, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleParent) {
		return org.ParentAuthority{}, ErrForbidden
	}
	return s.repo.ParentAuthority(ctx, actor.ID)
}

func (s *Service) ParentAuthorities(
	ctx context.Context,
	parentUserIDs []string,
) (map[string]org.ParentAuthority, error) {
	if len(parentUserIDs) > 500 {
		return nil, ErrInvalidInput
	}
	seen := make(map[string]struct{}, len(parentUserIDs))
	ids := make([]string, 0, len(parentUserIDs))
	for _, raw := range parentUserIDs {
		id := strings.TrimSpace(raw)
		if id == "" {
			continue
		}
		if _, exists := seen[id]; exists {
			continue
		}
		seen[id] = struct{}{}
		ids = append(ids, id)
	}
	return s.repo.ParentAuthorities(ctx, ids)
}

func (s *Service) TeacherWorkspace(
	ctx context.Context,
	actor identity.User,
) (org.TeacherWorkspace, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleTeacher) {
		return org.TeacherWorkspace{}, ErrForbidden
	}
	workspace, err := s.repo.TeacherWorkspace(ctx, actor.ID)
	if err != nil {
		return org.TeacherWorkspace{}, err
	}
	if s.platformTrainerResolver != nil {
		workspace.PlatformTrainer, err = s.platformTrainerResolver.HasActiveTrainerScope(ctx, actor.ID)
		if err != nil {
			return org.TeacherWorkspace{}, err
		}
	}
	return workspace, nil
}
