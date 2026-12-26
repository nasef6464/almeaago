package application

import (
	"context"
	"errors"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/platform/checkpoints"
)

type checkpointFixture struct {
	interactiveFixture
	results []checkpoints.Result
}

func (f *checkpointFixture) ListCheckpointResults(_ context.Context, _, _, _, _ string) ([]checkpoints.Result, error) {
	return f.results, nil
}
func (f *checkpointFixture) SaveCheckpointResult(_ context.Context, _, _, _, _ string, _ int, result checkpoints.Result) error {
	f.results = append(f.results, result)
	return nil
}

func TestCheckpointServerGradesAndRejectsOldMandatoryIDs(t *testing.T) {
	ctx := context.Background()
	student := identity.User{ID: "student", Roles: []identity.Role{identity.RoleStudent}}
	f := &checkpointFixture{}
	f.stored = []string{"q-required", "q-optional"}
	f.lesson = content.LearnerLessonDetail{LearnerLessonSummary: content.LearnerLessonSummary{ID: "lesson", LessonType: content.LessonVideo, IsPreview: true}, CheckpointRevision: 4, ContentText: `{"interactiveQuestions":[{"id":"q-required","mustPass":true,"inlineQuestion":{"text":"Q","options":["A","B"],"correctOptionIndex":1}},{"id":"q-optional"}]}`}
	s := NewServiceWithAuthorScope(f, f, courseAccessStub{configured: true, reason: "paid_required"})
	ids, err := s.ListInteractiveAnswers(ctx, student, "course", "lesson")
	if err != nil || len(ids) != 1 || ids[0] != "q-optional" {
		t.Fatalf("legacy mandatory ID was returned: %v %v", ids, err)
	}
	if err := s.AddInteractiveAnswers(ctx, student, "course", "lesson", []string{"q-optional", "q-required"}); !errors.Is(err, ErrInvalidInput) || len(f.writes) != 0 {
		t.Fatalf("mixed legacy batch was written: %v", err)
	}
	wrong, right := 0, 1
	request := CheckpointSubmission{QuestionID: "q-required", Revision: 4, SelectedOptionIndex: &wrong}
	correct, completed, err := s.SubmitCheckpoint(ctx, student, "course", "", "lesson", request)
	if err != nil || correct || completed || len(f.results) != 0 {
		t.Fatalf("wrong accepted: %v %v %v", correct, completed, err)
	}
	request.SelectedOptionIndex = &right
	request.Revision = 3
	if _, _, err = s.SubmitCheckpoint(ctx, student, "course", "", "lesson", request); !errors.Is(err, content.ErrConflict) {
		t.Fatalf("stale accepted: %v", err)
	}
	request.Revision = 4
	correct, completed, err = s.SubmitCheckpoint(ctx, student, "course", "", "lesson", request)
	if err != nil || !correct || !completed || len(f.results) != 1 || !f.results[0].Passed {
		t.Fatalf("correct not recorded: %v %v %v", correct, completed, err)
	}
	ids, err = s.ListInteractiveAnswers(ctx, student, "course", "lesson")
	if err != nil || len(ids) != 2 {
		t.Fatalf("correct result missed: %v %v", ids, err)
	}
}

func TestGuestCannotGradeProtectedCheckpointMedia(t *testing.T) {
	ctx := context.Background()
	f := &checkpointFixture{}
	f.lesson = content.LearnerLessonDetail{LearnerLessonSummary: content.LearnerLessonSummary{ID: "lesson", LessonType: content.LessonVideo, IsPreview: true}, CheckpointRevision: 4, ContentText: `{"interactiveQuestions":[{"id":"image","mustPass":true,"inlineQuestion":{"text":"","imageAssetId":"asset-1","options":["",""],"correctOptionIndex":1}},{"id":"option-image","mustPass":false,"inlineQuestion":{"text":"Choose","optionAssetIds":["asset-2",""],"options":["","B"],"correctOptionIndex":0}},{"id":"text","mustPass":true,"inlineQuestion":{"text":"Q","options":["A","B"],"correctOptionIndex":1}}]}`}
	s := NewServiceWithAuthorScope(f, f, courseAccessStub{configured: true, reason: "paid_required"})
	guest := identity.User{}
	student := identity.User{ID: "student", Roles: []identity.Role{identity.RoleStudent}}
	right := 1
	for _, req := range []CheckpointSubmission{{QuestionID: "image", Revision: 4, SelectedOptionIndex: &right}, {QuestionID: "option-image", Revision: 4, Dismiss: true}} {
		correct, completed, err := s.SubmitCheckpoint(ctx, guest, "course", "", "lesson", req)
		if !errors.Is(err, ErrForbidden) || correct || completed {
			t.Fatalf("guest grading protected media: %v %v %v", correct, completed, err)
		}
	}
	if len(f.results) != 0 {
		t.Fatal("guest results persisted")
	}
	correct, completed, err := s.SubmitCheckpoint(ctx, guest, "course", "", "lesson", CheckpointSubmission{QuestionID: "text", Revision: 4, SelectedOptionIndex: &right})
	if err != nil || !correct || !completed || len(f.results) != 0 {
		t.Fatalf("ordinary guest text preview broken: %v %v %v", correct, completed, err)
	}
	correct, completed, err = s.SubmitCheckpoint(ctx, student, "course", "", "lesson", CheckpointSubmission{QuestionID: "image", Revision: 4, SelectedOptionIndex: &right})
	if err != nil || !correct || !completed || len(f.results) != 1 || !f.results[0].Passed {
		t.Fatalf("authenticated image grade failed: %v %v %v", correct, completed, err)
	}
}
