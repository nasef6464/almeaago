package application

import (
	"context"
	"strings"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/platform/checkpoints"
	"github.com/nasef6464/almeaago/internal/platform/studentquestion"
)

type checkpointRepository interface {
	ListCheckpointResults(context.Context, string, string, string, string) ([]checkpoints.Result, error)
	SaveCheckpointResult(context.Context, string, string, string, string, int, checkpoints.Result) error
}

type CheckpointSubmission struct {
	QuestionID          string
	Revision            int
	SelectedOptionIndex *int
	Dismiss             bool
}

func (s *Service) checkpointDefinitions(ctx context.Context, actor identity.User, courseID, topicID, lessonID string) (content.LearnerLessonDetail, []checkpoints.Definition, error) {
	if (strings.TrimSpace(courseID) == "") == (strings.TrimSpace(topicID) == "") {
		return content.LearnerLessonDetail{}, nil, ErrInvalidInput
	}
	var row content.LearnerLessonDetail
	var err error
	if courseID != "" {
		row, err = s.authorizedCourseLesson(ctx, actor, courseID, lessonID)
	} else {
		row, err = s.LearnerFoundationLesson(ctx, actor, topicID, lessonID)
	}
	if err != nil {
		return row, nil, err
	}
	if !strings.EqualFold(row.ID, strings.TrimSpace(lessonID)) {
		return row, nil, content.ErrNotFound
	}
	if row.LessonType != content.LessonVideo {
		return row, nil, content.ErrNotFound
	}
	definitions, err := checkpoints.Parse(row.ContentText)
	if err != nil {
		return row, nil, content.ErrConflict
	}
	return row, definitions, nil
}

func (s *Service) SubmitCheckpoint(ctx context.Context, actor identity.User, courseID, topicID, lessonID string, in CheckpointSubmission) (studentquestion.GradeResult, error) {
	row, definitions, err := s.checkpointDefinitions(ctx, actor, courseID, topicID, lessonID)
	if err != nil {
		return studentquestion.GradeResult{}, err
	}
	if in.Revision < 1 || in.Revision != row.CheckpointRevision {
		return studentquestion.GradeResult{}, content.ErrConflict
	}
	for _, d := range definitions {
		if d.ID != in.QuestionID {
			continue
		}
		if actor.ID == "" && d.ProtectedMedia() {
			return studentquestion.GradeResult{}, ErrForbidden
		}
		if in.Dismiss {
			if d.Required || in.SelectedOptionIndex != nil {
				return studentquestion.GradeResult{}, ErrInvalidInput
			}
		} else if in.SelectedOptionIndex == nil || !d.ValidChoice(*in.SelectedOptionIndex) {
			return studentquestion.GradeResult{}, ErrInvalidInput
		}
		correct := !in.Dismiss && d.Correct(*in.SelectedOptionIndex)
		completed := correct || (!d.Required && (in.Dismiss || d.ActionOnFail != "rewatch"))
		if completed && actor.ID != "" && actor.HasRole(identity.RoleStudent) {
			repo, ok := s.repo.(checkpointRepository)
			if !ok {
				return studentquestion.GradeResult{}, content.ErrConflict
			}
			if err := repo.SaveCheckpointResult(ctx, actor.ID, courseID, topicID, row.ID, row.CheckpointRevision, checkpoints.Result{ID: d.ID, Fingerprint: d.Fingerprint, Passed: correct}); err != nil {
				return studentquestion.GradeResult{}, err
			}
		}
		return studentquestion.Reveal(correct, completed, d.InlineQuestion.CorrectOptionIndex, ""), nil
	}
	return studentquestion.GradeResult{}, ErrInvalidInput
}

func (s *Service) CurrentCheckpointResults(ctx context.Context, actor identity.User, courseID, topicID, lessonID string) ([]string, error) {
	if actor.ID == "" || !actor.HasRole(identity.RoleStudent) {
		return nil, ErrForbidden
	}
	row, definitions, err := s.checkpointDefinitions(ctx, actor, courseID, topicID, lessonID)
	if err != nil {
		return nil, err
	}
	results := []string{}
	if len(definitions) == 0 {
		return results, nil
	}
	repo, ok := s.repo.(checkpointRepository)
	if !ok {
		return nil, content.ErrConflict
	}
	stored, err := repo.ListCheckpointResults(ctx, actor.ID, courseID, topicID, row.ID)
	if err != nil {
		return nil, err
	}
	for _, d := range definitions {
		for _, r := range stored {
			if r.ID == d.ID && r.Fingerprint == d.Fingerprint && (r.Passed || !d.Required) {
				results = append(results, d.ID)
				break
			}
		}
	}
	return results, nil
}
