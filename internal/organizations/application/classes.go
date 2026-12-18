package application

import (
	"context"
	"encoding/json"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// classes.go contains the class use cases (list, create, update, archive) and
// their input contracts.

type CreateClassInput struct {
	Code     string
	Name     string
	Metadata json.RawMessage
}

type UpdateClassInput struct {
	Name     *string
	Status   *org.ClassStatus
	Metadata *json.RawMessage
}

func (s *Service) ListClasses(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	query org.ClassListQuery,
) (org.ClassPage, error) {
	if !canReadOrganizations(actor) {
		return org.ClassPage{}, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.ClassPage{}, ErrInvalidInput
	}
	allowed, err := s.repo.CanAccessSchool(ctx, accessOf(actor), schoolID)
	if err != nil {
		return org.ClassPage{}, err
	}
	if !allowed {
		return org.ClassPage{}, ErrForbidden
	}
	if query.Status != nil && !org.ValidClassStatus(*query.Status) {
		return org.ClassPage{}, ErrInvalidInput
	}
	query.Search = strings.TrimSpace(query.Search)
	if len(query.Search) > 120 {
		return org.ClassPage{}, ErrInvalidInput
	}
	query = normalizeClassQuery(query)
	return s.repo.ListClasses(ctx, accessOf(actor), schoolID, query)
}

func (s *Service) CreateClass(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	input CreateClassInput,
) (org.Class, error) {
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.Class{}, ErrInvalidInput
	}
	if err := s.requireClassManagement(ctx, actor, schoolID); err != nil {
		return org.Class{}, err
	}

	name := strings.TrimSpace(input.Name)
	if name == "" || len(name) > 160 {
		return org.Class{}, ErrInvalidInput
	}
	code := normalizeCode(input.Code)
	if code == "" {
		var err error
		code, err = randomCode("CLS")
		if err != nil {
			return org.Class{}, err
		}
	}
	metadata, err := normalizeMetadata(input.Metadata)
	if err != nil {
		return org.Class{}, err
	}
	return s.repo.CreateClass(ctx, actor.ID, schoolID, org.ClassWrite{
		Code:     code,
		Name:     name,
		Status:   org.ClassStatusActive,
		Metadata: metadata,
	})
}

func (s *Service) UpdateClass(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	classID string,
	input UpdateClassInput,
) (org.Class, error) {
	schoolID = strings.TrimSpace(schoolID)
	classID = strings.TrimSpace(classID)
	if schoolID == "" || classID == "" {
		return org.Class{}, ErrInvalidInput
	}
	if err := s.requireClassManagement(ctx, actor, schoolID); err != nil {
		return org.Class{}, err
	}

	patch := org.ClassPatch{Status: input.Status}
	if input.Name != nil {
		name := strings.TrimSpace(*input.Name)
		if name == "" || len(name) > 160 {
			return org.Class{}, ErrInvalidInput
		}
		patch.Name = &name
	}
	if input.Status != nil {
		if !org.ValidClassStatus(*input.Status) || *input.Status == org.ClassStatusArchived {
			return org.Class{}, ErrInvalidInput
		}
	}
	if input.Metadata != nil {
		metadata, err := normalizeMetadata(*input.Metadata)
		if err != nil {
			return org.Class{}, err
		}
		patch.Metadata = &metadata
	}
	if patch.Name == nil && patch.Status == nil && patch.Metadata == nil {
		return org.Class{}, ErrInvalidInput
	}
	return s.repo.UpdateClass(ctx, actor.ID, schoolID, classID, patch)
}

func (s *Service) ArchiveClass(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	classID string,
) (org.Class, error) {
	schoolID = strings.TrimSpace(schoolID)
	classID = strings.TrimSpace(classID)
	if schoolID == "" || classID == "" {
		return org.Class{}, ErrInvalidInput
	}
	if err := s.requireClassManagement(ctx, actor, schoolID); err != nil {
		return org.Class{}, err
	}
	return s.repo.ArchiveClass(ctx, actor.ID, schoolID, classID)
}
