package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// director_directory.go contains the school director directory use cases.

type UpsertDirectorInput struct {
	UserID      string
	Status      org.MembershipStatus
	Permissions []string
}

func (s *Service) ListDirectors(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	query org.DirectorQuery,
) (org.DirectorPage, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return org.DirectorPage{}, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.DirectorPage{}, ErrInvalidInput
	}
	if query.Status != nil && !org.ValidMembershipStatus(*query.Status) {
		return org.DirectorPage{}, ErrInvalidInput
	}
	query.Page = clampPage(query.Page)
	query.Limit = clampLimit(query.Limit)
	return s.repo.ListDirectors(ctx, schoolID, query)
}

func (s *Service) UpsertDirector(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	input UpsertDirectorInput,
) (org.DirectorRecord, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return org.DirectorRecord{}, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	userID := strings.TrimSpace(input.UserID)
	if schoolID == "" || userID == "" {
		return org.DirectorRecord{}, ErrInvalidInput
	}

	status := input.Status
	if status == "" {
		status = org.MembershipStatusActive
	}
	if status != org.MembershipStatusActive && status != org.MembershipStatusRevoked {
		return org.DirectorRecord{}, ErrInvalidInput
	}

	permissions := input.Permissions
	if permissions == nil {
		permissions = append([]string(nil), org.DefaultSchoolDirectorPermissions...)
	}
	normalized, err := normalizeDirectorPermissions(permissions)
	if err != nil {
		return org.DirectorRecord{}, err
	}

	return s.repo.UpsertDirector(ctx, actor.ID, schoolID, org.DirectorWrite{
		UserID:      userID,
		Status:      status,
		Permissions: normalized,
	})
}
