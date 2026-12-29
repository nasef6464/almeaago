package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// school_students.go contains the school student use cases: the scoped roster
// read and admin student onboarding.

func (s *Service) Roster(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	query org.RosterQuery,
) (org.RosterPage, error) {
	if !actor.HasRole(identity.RoleAdmin) &&
		!actor.HasRole(identity.RoleSupervisor) &&
		!actor.HasRole(identity.RoleTeacher) &&
		!actor.HasRole(identity.RoleSchoolAdmin) {
		return org.RosterPage{}, ErrForbidden
	}

	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.RosterPage{}, ErrInvalidInput
	}
	allowed, err := s.repo.CanAccessSchool(ctx, accessOf(actor), schoolID)
	if err != nil {
		return org.RosterPage{}, err
	}
	if !allowed {
		return org.RosterPage{}, ErrForbidden
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleSupervisor) {
		if query.Role != nil && *query.Role != identity.RoleStudent {
			return org.RosterPage{}, ErrForbidden
		}
		role := identity.RoleStudent
		query.Role = &role
	}
	if actor.HasRole(identity.RoleSchoolAdmin) && !actor.HasRole(identity.RoleAdmin) {
		permitted, err := s.repo.HasSchoolPermission(ctx, actor.ID, schoolID, permissionSchoolStudentsView)
		if err != nil {
			return org.RosterPage{}, err
		}
		if !permitted {
			return org.RosterPage{}, ErrForbidden
		}
		if query.Role != nil && *query.Role != identity.RoleStudent {
			return org.RosterPage{}, ErrForbidden
		}
		role := identity.RoleStudent
		query.Role = &role
	}

	query.Page = clampPage(query.Page)
	query.Limit = clampLimit(query.Limit)
	query.Search = strings.TrimSpace(query.Search)
	query.ClassID = strings.TrimSpace(query.ClassID)
	if len(query.Search) > 120 {
		return org.RosterPage{}, ErrInvalidInput
	}
	if query.Role != nil && !identity.ValidRole(*query.Role) {
		return org.RosterPage{}, ErrInvalidInput
	}
	return s.repo.Roster(ctx, accessOf(actor), schoolID, query)
}

func (s *Service) AdminAddStudent(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	input org.DirectorStudentCreate,
) (org.DirectorStudentMutationResult, error) {
	schoolID = strings.TrimSpace(schoolID)
	input.Name = strings.TrimSpace(input.Name)
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	input.ClassID = strings.TrimSpace(input.ClassID)

	if schoolID == "" ||
		len(input.Name) < 2 ||
		len(input.Name) > 120 ||
		!validDirectorEmail(input.Email) ||
		!identity.ValidPassword(input.Password) ||
		input.ClassID == "" {
		return org.DirectorStudentMutationResult{}, ErrInvalidInput
	}
	if !actor.HasRole(identity.RoleAdmin) {
		return org.DirectorStudentMutationResult{}, ErrForbidden
	}
	return s.repo.DirectorAddStudent(ctx, actor.ID, schoolID, input)
}

// SupervisorAddStudent uses the canonical student writer, but checks the
// explicit delegation transactionally and never inherits director permissions.
func (s *Service) SupervisorAddStudent(ctx context.Context, actor identity.User, schoolID string, input org.DirectorStudentCreate) (org.DirectorStudentMutationResult, error) {
	if !actor.HasRole(identity.RoleSupervisor) || actor.Status != "active" {
		return org.DirectorStudentMutationResult{}, ErrForbidden
	}
	input.Name = strings.TrimSpace(input.Name)
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	if !directorSchoolUUIDPattern.MatchString(schoolID) || !directorSchoolUUIDPattern.MatchString(input.ClassID) || len(input.Name) < 2 || len(input.Name) > 120 || !validDirectorEmail(input.Email) || !identity.ValidPassword(input.Password) {
		return org.DirectorStudentMutationResult{}, ErrInvalidInput
	}
	input.DelegatedSupervisor = true
	return s.repo.DirectorAddStudent(ctx, actor.ID, schoolID, input)
}
