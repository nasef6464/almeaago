package application

import (
	"context"
	"errors"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

const validCheckpointBody = `{"interactiveQuestions":[{"id":"bank-1","timestamp":20,"rewatchTimestamp":5,"mustPass":true,"actionOnFail":"rewatch","inlineQuestion":{"text":"Question","options":["A","B"],"correctOptionIndex":0}}]}`

type checkpointLessonRepo struct {
	repoStub
	lesson content.Lesson
	writes int
}

func (r *checkpointLessonRepo) CreateLesson(_ context.Context, _ string, _ content.LessonWrite) (content.Lesson, error) {
	r.writes++
	return content.Lesson{}, nil
}
func (r *checkpointLessonRepo) GetLesson(_ context.Context, _ string) (content.Lesson, error) {
	return r.lesson, nil
}
func (r *checkpointLessonRepo) UpdateLesson(_ context.Context, _ string, _ string, _ int, _ content.LessonWrite) (content.Lesson, error) {
	r.writes++
	return r.lesson, nil
}
func (r *checkpointLessonRepo) SetLessonWorkflow(_ context.Context, _ string, _ string, _ int, _ content.WorkflowStatus, _ string) (content.Lesson, error) {
	r.writes++
	return r.lesson, nil
}

func TestInteractiveCheckpointAuthoringRejectsUnsupportedBeforePersistence(t *testing.T) {
	ctx := context.Background()
	admin := staffActor(identity.RoleAdmin)
	repo := &checkpointLessonRepo{}
	service := NewService(repo)
	input := LessonInput{PathID: "path-1", SubjectID: "subject-1", Title: "Video", LessonType: content.LessonVideo,
		DurationSeconds: 40, VideoSource: "vimeo", VideoURL: "https://vimeo.com/123", SkillIDs: []string{"skill-1"}, ContentText: validCheckpointBody}
	if _, err := service.CreateLesson(ctx, admin, input); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("unsupported checkpoint create: %v", err)
	}
	if repo.writes != 0 {
		t.Fatal("invalid lesson persisted")
	}
	input.ContentText = "ordinary video"
	if _, err := service.CreateLesson(ctx, admin, input); err != nil {
		t.Fatalf("noninteractive Vimeo rejected: %v", err)
	}
	if repo.writes != 1 {
		t.Fatal("ordinary video was not persisted")
	}

	repo.lesson = content.Lesson{ID: "lesson-1", PathID: "path-1", SubjectID: "subject-1", Title: "Existing video", LessonType: content.LessonVideo,
		DurationSeconds: 40, VideoSource: "vimeo", VideoURL: "https://vimeo.com/123", SkillIDs: []string{"skill-1"}, ContentText: validCheckpointBody,
		OwnerType: content.OwnerPlatform, WorkflowStatus: content.WorkflowDraft, Revision: 1}
	input.ContentText = validCheckpointBody
	input.Title = "Metadata edit"
	if _, err := service.UpdateLesson(ctx, admin, "lesson-1", UpdateLessonInput{LessonInput: input, ExpectedRevision: 1}); err != nil {
		t.Fatalf("legacy metadata edit rejected: %v", err)
	}
	if repo.writes != 2 {
		t.Fatal("metadata edit did not persist")
	}
	input.DurationSeconds = 15
	if _, err := service.UpdateLesson(ctx, admin, "lesson-1", UpdateLessonInput{LessonInput: input, ExpectedRevision: 1}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("duration edit: %v", err)
	}
	if _, err := service.SetLessonWorkflow(ctx, admin, "lesson-1", WorkflowInput{ExpectedRevision: 1, Status: content.WorkflowPendingReview}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid checkpoint workflow: %v", err)
	}
	if repo.writes != 2 {
		t.Fatal("invalid checkpoint change persisted")
	}
	input.DurationSeconds = 40
	input.VideoSource = "youtube"
	input.VideoURL = "https://youtu.be/abcDE1234_-"
	if _, err := service.UpdateLesson(ctx, admin, "lesson-1", UpdateLessonInput{LessonInput: input, ExpectedRevision: 1}); err != nil {
		t.Fatalf("corrected video rejected: %v", err)
	}
	if repo.writes != 3 {
		t.Fatal("valid correction did not persist")
	}
}
