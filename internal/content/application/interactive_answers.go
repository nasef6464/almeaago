package application

import (
	"context"
	"encoding/json"
	"strings"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type interactiveAnswersRepository interface {
	ListInteractiveAnswers(ctx context.Context, studentID, courseID, lessonID string) ([]string, error)
	AddInteractiveAnswers(ctx context.Context, studentID, courseID, lessonID string, questionIDs []string) error
}

func (s *Service) interactiveAnswerQuestions(ctx context.Context, actor identity.User, courseID, lessonID string) (map[string]struct{}, error) {
	if actor.ID == "" || !actor.HasRole(identity.RoleStudent) {
		return nil, ErrForbidden
	}
	lesson, err := s.authorizedCourseLesson(ctx, actor, courseID, lessonID)
	if err != nil {
		return nil, err
	}
	if lesson.LessonType != content.LessonVideo {
		return nil, content.ErrNotFound
	}
	var data struct {
		Questions []struct {
			ID       string `json:"id"`
			MustPass bool   `json:"mustPass"`
		} `json:"interactiveQuestions"`
	}
	allowed := make(map[string]struct{})
	// Video descriptions can be plain text. No authored question list means
	// that there are no interactive answers for this lesson.
	if json.Unmarshal([]byte(lesson.ContentText), &data) == nil {
		for _, question := range data.Questions {
			if strings.TrimSpace(question.ID) != "" && !question.MustPass {
				allowed[question.ID] = struct{}{}
			}
		}
	}
	return allowed, nil
}

func (s *Service) ListInteractiveAnswers(ctx context.Context, actor identity.User, courseID, lessonID string) ([]string, error) {
	courseID, lessonID = strings.TrimSpace(courseID), strings.TrimSpace(lessonID)
	allowed, err := s.interactiveAnswerQuestions(ctx, actor, courseID, lessonID)
	if err != nil {
		return nil, err
	}
	out := []string{}
	if _, ok := s.repo.(checkpointRepository); ok {
		out, err = s.CurrentCheckpointResults(ctx, actor, courseID, "", lessonID)
		if err != nil {
			return nil, err
		}
	}
	if len(allowed) == 0 {
		return out, nil
	}
	repo, ok := s.repo.(interactiveAnswersRepository)
	if !ok {
		return nil, content.ErrConflict
	}
	ids, err := repo.ListInteractiveAnswers(ctx, actor.ID, courseID, lessonID)
	if err != nil {
		return nil, err
	}
	for _, id := range ids {
		if _, ok := allowed[id]; ok {
			found := false
			for _, existing := range out {
				if existing == id {
					found = true
					break
				}
			}
			if !found {
				out = append(out, id)
			}
		}
	}
	return out, nil
}

func (s *Service) AddInteractiveAnswers(ctx context.Context, actor identity.User, courseID, lessonID string, ids []string) error {
	courseID, lessonID = strings.TrimSpace(courseID), strings.TrimSpace(lessonID)
	allowed, err := s.interactiveAnswerQuestions(ctx, actor, courseID, lessonID)
	if err != nil {
		return err
	}
	if len(ids) == 0 || len(ids) > 100 {
		return ErrInvalidInput
	}
	for _, id := range ids {
		if _, ok := allowed[id]; !ok {
			return ErrInvalidInput
		}
	}
	repo, ok := s.repo.(interactiveAnswersRepository)
	if !ok {
		return content.ErrConflict
	}
	return repo.AddInteractiveAnswers(ctx, actor.ID, courseID, lessonID, ids)
}
