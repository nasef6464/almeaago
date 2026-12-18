package application

import (
	"context"
	"errors"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (s *Service) requireAuthorScope(ctx context.Context, actor identity.User, pathID, subjectID string) error {
	if actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	if !actor.HasRole(identity.RoleTeacher) || s.scope == nil {
		return ErrForbidden
	}
	ok, err := s.scope.CanAuthor(ctx, actor.ID, pathID, subjectID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrForbidden
	}
	return nil
}

func (s *Service) requireSchoolScope(ctx context.Context, actor identity.User, schoolID string) error {
	if actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	if !actor.HasRole(identity.RoleSchoolAdmin) && !actor.HasRole(identity.RoleSupervisor) {
		return ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if !validUUID(schoolID) {
		return ErrForbidden
	}
	auth, ok := s.repo.(SchoolAuthorizer)
	if !ok {
		return ErrForbidden
	}
	allowed, err := auth.CanManageSchool(ctx, actor.ID, schoolID)
	if err != nil {
		return err
	}
	if !allowed {
		return ErrForbidden
	}
	return nil
}

func (s *Service) validateAssignedTeacherScope(ctx context.Context, userID, pathID, subjectID string) error {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return nil
	}
	if s.scope == nil {
		return question.ErrConflict
	}
	ok, err := s.scope.CanAuthor(ctx, userID, pathID, subjectID)
	if err != nil {
		return err
	}
	if !ok {
		return question.ErrConflict
	}
	return nil
}

func (s *Service) canReview(ctx context.Context, userID, pathID, subjectID string) (bool, error) {
	if s.reviewerScope != nil {
		return s.reviewerScope.CanReviewQuestions(ctx, userID, pathID, subjectID)
	}
	if s.scope != nil {
		return s.scope.CanAuthor(ctx, userID, pathID, subjectID)
	}
	return false, nil
}

func (s *Service) validateAssignedReviewerScope(ctx context.Context, userID, pathID, subjectID string) error {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return nil
	}
	ok, err := s.canReview(ctx, userID, pathID, subjectID)
	if err != nil {
		return err
	}
	if !ok {
		return question.ErrConflict
	}
	return nil
}

func (s *Service) requireRowAccess(ctx context.Context, actor identity.User, row question.Question) (bool, error) {
	if actor.HasRole(identity.RoleAdmin) {
		return true, nil
	}
	if row.OwnerType == question.OwnerSchool && (actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor)) {
		if err := s.requireSchoolScope(ctx, actor, row.OwnerID); err == nil {
			return true, nil
		} else if !errors.Is(err, ErrForbidden) {
			return false, err
		}
	}
	if actor.HasRole(identity.RoleTeacher) && canEdit(actor, row) {
		if err := s.requireAuthorScope(ctx, actor, row.PathID, row.SubjectID); err != nil {
			return false, err
		}
		return false, nil
	}
	if actor.HasRole(identity.RoleTeacher) && row.AssignedReviewerID == actor.ID {
		ok, err := s.canReview(ctx, actor.ID, row.PathID, row.SubjectID)
		if err != nil {
			return false, err
		}
		if !ok {
			return false, ErrForbidden
		}
		return false, nil
	}
	return false, ErrForbidden
}

func canEdit(actor identity.User, row question.Question) bool {
	if actor.HasRole(identity.RoleAdmin) {
		return true
	}
	if !actor.HasRole(identity.RoleTeacher) {
		return false
	}
	return row.OwnerType == question.OwnerTeacher && row.OwnerID == actor.ID || row.AssignedTeacherID == actor.ID
}
