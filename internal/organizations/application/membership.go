package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// membership.go contains the school membership upsert use case.

type UpsertMembershipInput struct {
	UserID string
	Role   identity.Role
	Status org.MembershipStatus
}

func (s *Service) UpsertMembership(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	input UpsertMembershipInput,
) (org.SchoolMembership, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return org.SchoolMembership{}, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	userID := strings.TrimSpace(input.UserID)
	if schoolID == "" ||
		userID == "" ||
		!org.ValidSchoolMembershipRole(input.Role) ||
		input.Role == identity.RoleSchoolAdmin {
		return org.SchoolMembership{}, ErrInvalidInput
	}
	status := input.Status
	if status == "" {
		status = org.MembershipStatusActive
	}
	if !org.ValidMembershipStatus(status) {
		return org.SchoolMembership{}, ErrInvalidInput
	}
	return s.repo.UpsertMembership(ctx, actor.ID, schoolID, org.MembershipWrite{
		UserID: userID,
		Role:   input.Role,
		Status: status,
	})
}
