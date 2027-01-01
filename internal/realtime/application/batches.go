package application

import (
	"context"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) AppendBatch(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	input AppendBatchInput,
) (realtime.Batch, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Batch{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Batch{}, err
	}
	input.Label = strings.TrimSpace(input.Label)
	if len(input.Label) > 160 || len(input.QuestionIDs) < 1 || len(input.QuestionIDs) > 20 {
		return realtime.Batch{}, ErrInvalidInput
	}
	existing, err := s.repo.SessionQuestions(ctx, session.ID)
	if err != nil {
		return realtime.Batch{}, err
	}
	if len(existing)+len(input.QuestionIDs) > 50 {
		return realtime.Batch{}, ErrInvalidInput
	}
	rows, err := s.questions.Resolve(ctx, input.QuestionIDs, session.SubjectID, question.ClassroomScope{SchoolID: session.SchoolID, TeacherID: session.TeacherID})
	if err != nil {
		return realtime.Batch{}, err
	}
	refs := make([]realtime.QuestionRef, 0, len(rows))
	for _, row := range rows {
		refs = append(refs, realtime.QuestionRef{ID: row.ID, Version: row.Version})
	}
	out, err := s.repo.AppendBatch(ctx, realtime.AppendBatchRecord{
		ActorUserID: actor.ID, SessionID: session.ID, Label: input.Label, Questions: refs,
	})
	if err == nil {
		s.emit(ctx, "batch.appended", session.ID, map[string]any{"batchId": out.ID, "batchNumber": out.BatchNumber})
	}
	return out, err
}

func (s *Service) Publish(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	ordinal int,
) (realtime.Session, error) {
	if ordinal < 0 {
		return realtime.Session{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Session{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Session{}, err
	}
	out, err := s.repo.PublishQuestion(ctx, session.ID, actor.ID, ordinal)
	if err == nil {
		s.emit(ctx, "question.published", session.ID, map[string]any{"ordinal": ordinal, "mode": out.PublishedMode})
	}
	return out, err
}

func (s *Service) Reveal(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	ordinal int,
) (realtime.PinnedQuestion, error) {
	if ordinal < 0 {
		return realtime.PinnedQuestion{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.PinnedQuestion{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.PinnedQuestion{}, err
	}
	out, err := s.repo.RevealQuestion(ctx, session.ID, actor.ID, ordinal)
	if err == nil {
		s.emit(ctx, "question.revealed", session.ID, map[string]any{"ordinal": ordinal})
	}
	return out, err
}

func (s *Service) EndBatch(
	ctx context.Context,
	actor identity.User,
	sessionID, batchID string,
) (realtime.Batch, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Batch{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Batch{}, err
	}
	out, err := s.repo.EndBatch(ctx, session.ID, strings.TrimSpace(batchID), actor.ID)
	if err == nil {
		s.emit(ctx, "batch.ended", session.ID, map[string]any{"batchId": out.ID})
	}
	return out, err
}

func (s *Service) Answer(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	ordinal, selectedOptionIndex int,
) (realtime.Response, error) {
	if !actor.HasRole(identity.RoleStudent) || ordinal < 0 || selectedOptionIndex < 0 {
		return realtime.Response{}, ErrForbidden
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Response{}, err
	}
	if session.Status != realtime.SessionLive {
		return realtime.Response{}, ErrConflict
	}
	if err := s.canStudentAccessSession(ctx, actor, session); err != nil {
		return realtime.Response{}, err
	}
	pinned, err := s.repo.QuestionByOrdinal(ctx, session.ID, ordinal)
	if err != nil {
		return realtime.Response{}, err
	}
	row, err := s.questions.ResolveOne(ctx, pinned.QuestionID, pinned.QuestionVersion)
	if err != nil {
		return realtime.Response{}, err
	}
	if selectedOptionIndex >= len(row.Options) || row.CorrectOptionIndex == nil {
		return realtime.Response{}, ErrInvalidInput
	}
	out, err := s.repo.UpsertAnswer(
		ctx, session.ID, actor.ID, ordinal, selectedOptionIndex, selectedOptionIndex == *row.CorrectOptionIndex,
	)
	if err == nil {
		s.emit(ctx, "response.updated", session.ID, map[string]any{"ordinal": ordinal})
	}
	return out, err
}

func (s *Service) Aggregate(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.Aggregate, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Aggregate{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.Aggregate{}, err
	}
	return s.repo.Aggregate(ctx, session.ID)
}
