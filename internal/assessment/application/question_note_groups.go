package application

import (
	"context"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type questionNoteGroupsRepository interface {
	ListQuestionNoteGroups(context.Context, int) ([]assessment.QuestionNoteGroup, bool, error)
	ListQuestionNoteDetails(context.Context, string, int, int) ([]assessment.QuestionNoteDetail, bool, error)
	SetQuestionNoteGroupStatus(context.Context, string, int, int, string) error
}

func (s *AttemptService) ListQuestionNoteGroups(ctx context.Context, actor identity.User, page int) ([]assessment.QuestionNoteGroup, bool, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, false, ErrForbidden
	}
	if page < 1 || page > 10000 {
		return nil, false, ErrInvalidInput
	}
	repo, ok := s.repo.(questionNoteGroupsRepository)
	if !ok {
		return nil, false, ErrWorkflow
	}
	return repo.ListQuestionNoteGroups(ctx, page)
}

func (s *AttemptService) ListQuestionNoteDetails(ctx context.Context, actor identity.User, id string, version, page int) ([]assessment.QuestionNoteDetail, bool, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, false, ErrForbidden
	}
	if !validUUID(id) || version < 1 || version > 2147483647 || page < 1 || page > 10000 {
		return nil, false, ErrInvalidInput
	}
	repo, ok := s.repo.(questionNoteGroupsRepository)
	if !ok {
		return nil, false, ErrWorkflow
	}
	return repo.ListQuestionNoteDetails(ctx, id, version, page)
}

func (s *AttemptService) SetQuestionNoteGroupStatus(ctx context.Context, actor identity.User, id string, version, revision int, status string) error {
	if !actor.HasRole(identity.RoleAdmin) {
		return ErrForbidden
	}
	if !validUUID(id) || version < 1 || version > 2147483647 || revision < 1 || revision >= 2147483647 {
		return ErrInvalidInput
	}
	switch status {
	case "new", "in_review", "resolved":
	default:
		return ErrInvalidInput
	}
	repo, ok := s.repo.(questionNoteGroupsRepository)
	if !ok {
		return ErrWorkflow
	}
	return repo.SetQuestionNoteGroupStatus(ctx, id, version, revision, status)
}
