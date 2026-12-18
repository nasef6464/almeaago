package application

import (
	"context"
	"encoding/json"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// schools.go contains the school administration use cases (list, read, create,
// update, archive) and their input contracts.

type CreateSchoolInput struct {
	Code     string
	Name     string
	Metadata json.RawMessage
}

type UpdateSchoolInput struct {
	Name     *string
	Status   *org.SchoolStatus
	Metadata *json.RawMessage
}

func (s *Service) ListSchools(
	ctx context.Context,
	actor identity.User,
	query org.SchoolListQuery,
) (org.SchoolPage, error) {
	if !canReadOrganizations(actor) {
		return org.SchoolPage{}, ErrForbidden
	}
	if query.Status != nil && !org.ValidSchoolStatus(*query.Status) {
		return org.SchoolPage{}, ErrInvalidInput
	}
	query.Search = strings.TrimSpace(query.Search)
	if len(query.Search) > 120 {
		return org.SchoolPage{}, ErrInvalidInput
	}
	query = normalizeSchoolQuery(query)
	return s.repo.ListSchools(ctx, accessOf(actor), query)
}

func (s *Service) SchoolByID(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) (org.School, error) {
	if !canReadOrganizations(actor) {
		return org.School{}, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.School{}, ErrInvalidInput
	}
	allowed, err := s.repo.CanAccessSchool(ctx, accessOf(actor), schoolID)
	if err != nil {
		return org.School{}, err
	}
	if !allowed {
		return org.School{}, ErrForbidden
	}
	return s.repo.SchoolByID(ctx, accessOf(actor), schoolID)
}

func (s *Service) CreateSchool(
	ctx context.Context,
	actor identity.User,
	input CreateSchoolInput,
) (org.School, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return org.School{}, ErrForbidden
	}
	name := strings.TrimSpace(input.Name)
	if name == "" || len(name) > 160 {
		return org.School{}, ErrInvalidInput
	}
	code := normalizeCode(input.Code)
	if code == "" {
		var err error
		code, err = randomCode("SCH")
		if err != nil {
			return org.School{}, err
		}
	}
	metadata, err := normalizeMetadata(input.Metadata)
	if err != nil {
		return org.School{}, err
	}
	return s.repo.CreateSchool(ctx, actor.ID, org.SchoolWrite{
		Code:     code,
		Name:     name,
		Status:   org.SchoolStatusActive,
		Metadata: metadata,
	})
}

func (s *Service) UpdateSchool(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	input UpdateSchoolInput,
) (org.School, error) {
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.School{}, ErrInvalidInput
	}
	if err := s.requireSchoolManagement(ctx, actor, schoolID); err != nil {
		return org.School{}, err
	}

	patch := org.SchoolPatch{Status: input.Status}
	if input.Name != nil {
		name := strings.TrimSpace(*input.Name)
		if name == "" || len(name) > 160 {
			return org.School{}, ErrInvalidInput
		}
		patch.Name = &name
	}
	if input.Status != nil {
		if !org.ValidSchoolStatus(*input.Status) || *input.Status == org.SchoolStatusArchived {
			return org.School{}, ErrInvalidInput
		}
	}
	if input.Metadata != nil {
		metadata, err := normalizeMetadata(*input.Metadata)
		if err != nil {
			return org.School{}, err
		}
		patch.Metadata = &metadata
	}
	if patch.Name == nil && patch.Status == nil && patch.Metadata == nil {
		return org.School{}, ErrInvalidInput
	}
	return s.repo.UpdateSchool(ctx, actor.ID, schoolID, patch)
}

func (s *Service) ArchiveSchool(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) (org.School, error) {
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.School{}, ErrInvalidInput
	}
	if err := s.requireSchoolManagement(ctx, actor, schoolID); err != nil {
		return org.School{}, err
	}
	return s.repo.ArchiveSchool(ctx, actor.ID, schoolID)
}
