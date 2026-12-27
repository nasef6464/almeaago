package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (s *Service) Create(ctx context.Context, actor identity.User, input CreateInput) (question.Question, error) {
	isSchoolStaff := actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor)
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) && !isSchoolStaff {
		return question.Question{}, ErrForbidden
	}
	if len(input.CollectionIDs) > 0 && !actor.HasRole(identity.RoleAdmin) {
		return question.Question{}, ErrForbidden
	}
	collectionIDs, err := normalizeCollectionIDs(input.CollectionIDs)
	if err != nil {
		return question.Question{}, err
	}
	sectionID := strings.TrimSpace(input.SectionID)
	if sectionID != "" && !actor.HasRole(identity.RoleAdmin) {
		return question.Question{}, ErrForbidden
	}
	if sectionID != "" && !sectionUUID.MatchString(sectionID) {
		return question.Question{}, ErrInvalidInput
	}
	code := strings.TrimSpace(input.QuestionCode)
	if code == "" || len(code) > 120 {
		return question.Question{}, ErrInvalidInput
	}
	version, err := normalizeVersion(input.Version)
	if err != nil {
		return question.Question{}, err
	}
	if err := validateVersionAssetUUIDs(version); err != nil {
		return question.Question{}, err
	}

	ownerType := input.OwnerType
	ownerID := strings.TrimSpace(input.OwnerID)
	assignedTeacherID := strings.TrimSpace(input.AssignedTeacherID)
	assignedReviewerID := strings.TrimSpace(input.AssignedReviewerID)
	switch {
	case actor.HasRole(identity.RoleAdmin):
		if ownerType == "" {
			ownerType = question.OwnerPlatform
		}
		if ownerType != question.OwnerPlatform && ownerType != question.OwnerTeacher && ownerType != question.OwnerSchool {
			return question.Question{}, ErrInvalidInput
		}
		if ownerType == question.OwnerPlatform {
			ownerID = ""
		}
		if (ownerType == question.OwnerTeacher || ownerType == question.OwnerSchool) && !validUUID(ownerID) {
			return question.Question{}, ErrInvalidInput
		}
		if assignedTeacherID != "" && !validUUID(assignedTeacherID) {
			return question.Question{}, ErrInvalidInput
		}
		if assignedReviewerID != "" && !validUUID(assignedReviewerID) {
			return question.Question{}, ErrInvalidInput
		}
		if assignedTeacherID != "" && assignedReviewerID != "" && assignedTeacherID == assignedReviewerID {
			return question.Question{}, ErrInvalidInput
		}
		if ownerType == question.OwnerTeacher {
			if err := s.validateAssignedTeacherScope(ctx, ownerID, version.PathID, version.SubjectID); err != nil {
				return question.Question{}, err
			}
		}
		if err := s.validateAssignedTeacherScope(ctx, assignedTeacherID, version.PathID, version.SubjectID); err != nil {
			return question.Question{}, err
		}
		if err := s.validateAssignedReviewerScope(ctx, assignedReviewerID, version.PathID, version.SubjectID); err != nil {
			return question.Question{}, err
		}
	case isSchoolStaff && (ownerType == question.OwnerSchool || !actor.HasRole(identity.RoleTeacher)):
		if ownerType != question.OwnerSchool {
			return question.Question{}, ErrForbidden
		}
		if !validUUID(ownerID) {
			return question.Question{}, ErrInvalidInput
		}
		if err := s.requireSchoolScope(ctx, actor, ownerID); err != nil {
			return question.Question{}, err
		}
		assignedTeacherID = ""
		assignedReviewerID = ""
	case actor.HasRole(identity.RoleTeacher):
		if err := s.requireAuthorScope(ctx, actor, version.PathID, version.SubjectID); err != nil {
			return question.Question{}, err
		}
		ownerType = question.OwnerTeacher
		ownerID = actor.ID
		assignedTeacherID = actor.ID
		assignedReviewerID = ""
	default:
		return question.Question{}, ErrForbidden
	}

	reservationID := strings.TrimSpace(input.CreationReservationID)
	if reservationID != "" {
		if !actor.HasRole(identity.RoleAdmin) || ownerType != question.OwnerPlatform {
			return question.Question{}, ErrForbidden
		}
		if !validUUID(reservationID) {
			return question.Question{}, ErrInvalidInput
		}
	}
	return s.repo.Create(ctx, actor.ID, question.CreateCommand{
		CreationReservationID: reservationID,
		QuestionCode:          code,
		PathID:                version.PathID,
		SubjectID:             version.SubjectID,
		SectionID:             sectionID,
		CollectionIDs:         collectionIDs,
		OwnerType:             ownerType,
		OwnerID:               ownerID,
		AssignedTeacherID:     assignedTeacherID,
		AssignedReviewerID:    assignedReviewerID,
		Version:               version,
		SkillLinks:            append([]question.SkillLink(nil), version.SkillLinks...),
	})
}

type creationReservationRepository interface {
	ReserveCreation(context.Context, string, string) (question.CreationReservation, error)
}

func (s *Service) ReserveCreation(ctx context.Context, actor identity.User, code string) (question.CreationReservation, error) {
	if actor.ID == "" || !actor.HasRole(identity.RoleAdmin) {
		return question.CreationReservation{}, ErrForbidden
	}
	code = strings.TrimSpace(code)
	if code == "" || len(code) > 120 {
		return question.CreationReservation{}, ErrInvalidInput
	}
	repo, ok := s.repo.(creationReservationRepository)
	if !ok {
		return question.CreationReservation{}, question.ErrConflict
	}
	return repo.ReserveCreation(ctx, actor.ID, code)
}
