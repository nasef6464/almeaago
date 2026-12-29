package application

import (
	"context"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"sort"
	"strings"
)

func (s *Service) ListSupervisorPlacements(ctx context.Context, actor identity.User, schoolID string, page, limit int) (org.SupervisorPlacementPage, error) {
	if !actor.HasRole(identity.RoleAdmin) || actor.Status != "active" {
		return org.SupervisorPlacementPage{}, ErrForbidden
	}
	if !directorSchoolUUIDPattern.MatchString(schoolID) {
		return org.SupervisorPlacementPage{}, ErrInvalidInput
	}
	return s.repo.ListSupervisorPlacements(ctx, schoolID, clampPage(page), clampLimit(limit))
}
func (s *Service) SetSupervisorPlacement(ctx context.Context, actor identity.User, schoolID, userID string, input org.SupervisorPlacementWrite) (org.SupervisorPlacement, error) {
	if !actor.HasRole(identity.RoleAdmin) || actor.Status != "active" {
		return org.SupervisorPlacement{}, ErrForbidden
	}
	if !directorSchoolUUIDPattern.MatchString(schoolID) || !directorSchoolUUIDPattern.MatchString(userID) || len(input.ClassIDs) > 200 {
		return org.SupervisorPlacement{}, ErrInvalidInput
	}
	if (input.Scope != "school" && input.Scope != "classes" && input.Scope != "none") || (input.Scope == "classes" && len(input.ClassIDs) == 0) || (input.Scope != "classes" && len(input.ClassIDs) != 0) {
		return org.SupervisorPlacement{}, ErrInvalidInput
	}
	if input.EnrollmentLimit != nil && (*input.EnrollmentLimit < 0 || *input.EnrollmentLimit > 100000 || (input.Scope == "none" && *input.EnrollmentLimit > 0)) {
		return org.SupervisorPlacement{}, ErrInvalidInput
	}
	seen := map[string]bool{}
	for index, id := range input.ClassIDs {
		id = strings.ToLower(id)
		if !directorSchoolUUIDPattern.MatchString(id) || seen[id] {
			return org.SupervisorPlacement{}, ErrInvalidInput
		}
		seen[id] = true
		input.ClassIDs[index] = id
	}
	sort.Strings(input.ClassIDs)
	return s.repo.SetSupervisorPlacement(ctx, actor.ID, schoolID, userID, input)
}

func (s *Service) SupervisorEnrollmentQuota(ctx context.Context, actor identity.User, schoolID string) (org.SupervisorEnrollmentQuota, error) {
	if !actor.HasRole(identity.RoleSupervisor) || actor.Status != "active" {
		return org.SupervisorEnrollmentQuota{}, ErrForbidden
	}
	if !directorSchoolUUIDPattern.MatchString(schoolID) {
		return org.SupervisorEnrollmentQuota{}, ErrInvalidInput
	}
	return s.repo.SupervisorEnrollmentQuota(ctx, schoolID, actor.ID)
}
