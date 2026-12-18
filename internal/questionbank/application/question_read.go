package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (s *Service) StaffGet(ctx context.Context, actor identity.User, questionID string) (question.Question, error) {
	questionID = strings.TrimSpace(questionID)
	if !validUUID(questionID) {
		return question.Question{}, ErrInvalidInput
	}
	row, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return question.Question{}, err
	}
	if _, err := s.requireRowAccess(ctx, actor, row); err != nil {
		return question.Question{}, err
	}
	return row, nil
}

func (s *Service) LearnerGet(ctx context.Context, actor identity.User, questionID string) (question.Question, error) {
	if strings.TrimSpace(actor.ID) == "" {
		return question.Question{}, ErrForbidden
	}
	questionID = strings.TrimSpace(questionID)
	if !validUUID(questionID) {
		return question.Question{}, ErrInvalidInput
	}
	row, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return question.Question{}, err
	}
	if row.WorkflowStatus != question.WorkflowApproved {
		return question.Question{}, question.ErrNotFound
	}
	return row, nil
}
