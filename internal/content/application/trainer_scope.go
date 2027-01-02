package application

import (
	"context"
	"strings"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type TrainerScopeInput struct {
	PathIDs     []string                    `json:"pathIds"`
	SubjectIDs  []string                    `json:"subjectIds"`
	Permissions *content.TrainerPermissions `json:"permissions,omitempty"`
}

type trainerPermissionsStore interface {
	SetTrainerPermissions(ctx context.Context, actorUserID, userID string, perms content.TrainerPermissions) error
}

// normalizeTrainerPermissions zeroes the flags that have no server-side
// trainer counterpart (taxonomy/skills/foundation are admin-only), so a
// legacy stored true is never presented or re-saved as a real grant.
func normalizeTrainerPermissions(perms content.TrainerPermissions) content.TrainerPermissions {
	perms.ManageTaxonomy = false
	perms.ManageSkills = false
	perms.ManageFoundation = false
	return perms
}

func (s *Service) TrainerScope(ctx context.Context, actor identity.User, userID string) (content.TrainerScope, error) {
	userID = strings.TrimSpace(userID)
	if userID == "me" {
		userID = actor.ID
	}
	if !actor.HasRole(identity.RoleAdmin) && (!actor.HasRole(identity.RoleTeacher) || actor.ID != userID) {
		return content.TrainerScope{}, ErrForbidden
	}
	if userID == "" {
		return content.TrainerScope{}, ErrInvalidInput
	}
	scope, err := s.repo.GetTrainerScope(ctx, userID)
	if err != nil {
		return content.TrainerScope{}, err
	}
	scope.Permissions = normalizeTrainerPermissions(scope.Permissions)
	return scope, nil
}

func (s *Service) SetTrainerScope(ctx context.Context, actor identity.User, userID string, input TrainerScopeInput) (content.TrainerScope, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return content.TrainerScope{}, ErrForbidden
	}
	userID = strings.TrimSpace(userID)
	pathIDs := normalizeIDs(input.PathIDs)
	subjectIDs := normalizeIDs(input.SubjectIDs)
	if userID == "" || len(pathIDs) > 50 || len(subjectIDs) > 200 {
		return content.TrainerScope{}, ErrInvalidInput
	}
	scope, err := s.repo.SetTrainerScope(ctx, actor.ID, userID, pathIDs, subjectIDs)
	if err != nil {
		return content.TrainerScope{}, err
	}
	if input.Permissions != nil {
		perms := normalizeTrainerPermissions(*input.Permissions)
		if store, ok := s.repo.(trainerPermissionsStore); ok {
			if err := store.SetTrainerPermissions(ctx, actor.ID, userID, perms); err != nil {
				return content.TrainerScope{}, err
			}
			scope.Permissions = perms
		}
	}
	return scope, nil
}
