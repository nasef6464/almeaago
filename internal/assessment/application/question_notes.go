package application

import (
	"context"
	"strings"
	"unicode/utf8"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type questionNotesRepository interface {
	GetQuestionNote(ctx context.Context, studentID, attemptID, questionID string) (*string, error)
	SaveQuestionNote(ctx context.Context, studentID, attemptID, questionID, note string) error
	ListQuestionNotes(ctx context.Context, page int) ([]assessment.QuestionNote, bool, error)
}

func (s *AttemptService) SaveQuestionNote(ctx context.Context, actor identity.User, attemptID, questionID, note string) error {
	if err := requireStudent(actor); err != nil {
		return err
	}
	note = strings.TrimSpace(note)
	if !validUUID(attemptID) || !validUUID(questionID) || note == "" || !utf8.ValidString(note) || utf8.RuneCountInString(note) > 500 || strings.ContainsRune(note, 0) {
		return ErrInvalidInput
	}
	repo, ok := s.repo.(questionNotesRepository)
	if !ok {
		return ErrWorkflow
	}
	return repo.SaveQuestionNote(ctx, actor.ID, attemptID, questionID, note)
}

func (s *AttemptService) GetQuestionNote(ctx context.Context, actor identity.User, attemptID, questionID string) (*string, error) {
	if err := requireStudent(actor); err != nil {
		return nil, err
	}
	if !validUUID(attemptID) || !validUUID(questionID) {
		return nil, ErrInvalidInput
	}
	repo, ok := s.repo.(questionNotesRepository)
	if !ok {
		return nil, ErrWorkflow
	}
	return repo.GetQuestionNote(ctx, actor.ID, attemptID, questionID)
}

func (s *AttemptService) ListQuestionNotes(ctx context.Context, actor identity.User, page int) ([]assessment.QuestionNote, bool, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, false, ErrForbidden
	}
	if page < 1 || page > 10000 {
		return nil, false, ErrInvalidInput
	}
	repo, ok := s.repo.(questionNotesRepository)
	if !ok {
		return nil, false, ErrWorkflow
	}
	return repo.ListQuestionNotes(ctx, page)
}
