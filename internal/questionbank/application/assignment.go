package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (s *Service) SetAssignment(ctx context.Context, actor identity.User, questionID string, input AssignmentInput) (question.Question, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return question.Question{}, ErrForbidden
	}
	questionID = strings.TrimSpace(questionID)
	assignedTeacherID := strings.TrimSpace(input.AssignedTeacherID)
	assignedReviewerID := strings.TrimSpace(input.AssignedReviewerID)
	if !validUUID(questionID) {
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
	current, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return question.Question{}, err
	}
	if err := s.validateAssignedTeacherScope(ctx, assignedTeacherID, current.PathID, current.SubjectID); err != nil {
		return question.Question{}, err
	}
	if err := s.validateAssignedReviewerScope(ctx, assignedReviewerID, current.PathID, current.SubjectID); err != nil {
		return question.Question{}, err
	}
	repo, ok := s.repo.(AssignmentRepository)
	if !ok {
		return question.Question{}, ErrForbidden
	}
	return repo.SetAssignment(ctx, actor.ID, questionID, assignedTeacherID, assignedReviewerID)
}
