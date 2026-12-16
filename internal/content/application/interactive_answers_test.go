package application

import (
	"context"
	"errors"
	"reflect"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type interactiveFixture struct {
	commerceAccessRepo
	stored []string
	scope  []string
	writes [][]string
}

func (f *interactiveFixture) ListInteractiveAnswers(_ context.Context, studentID, courseID, lessonID string) ([]string, error) {
	f.scope = []string{studentID, courseID, lessonID}
	return f.stored, nil
}

func (f *interactiveFixture) AddInteractiveAnswers(_ context.Context, studentID, courseID, lessonID string, ids []string) error {
	f.scope = []string{studentID, courseID, lessonID}
	f.writes = append(f.writes, ids)
	return nil
}

func TestInteractiveAnswerProgressUsesAuthoredVideoAndLessonAccess(t *testing.T) {
	ctx := context.Background()
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	f := &interactiveFixture{stored: []string{"q1", "retired"}}
	f.lesson = content.LearnerLessonDetail{
		LearnerLessonSummary: content.LearnerLessonSummary{ID: "lesson-1", LessonType: content.LessonVideo},
		ContentText:          `{"interactiveQuestions":[{"id":"q1"},{"id":"q2"}]}`,
		VideoSource:          "upload", // Sync only needs the definition, not a signed media URL.
	}
	service := NewServiceWithAuthorScope(f, f, courseAccessStub{configured: true, reason: "paid_required"})
	if _, err := service.ListInteractiveAnswers(ctx, student, "course-1", "lesson-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("lesson entitlement: got %v", err)
	}
	f.lesson.IsPreview = true
	got, err := service.ListInteractiveAnswers(ctx, student, "course-1", "lesson-1")
	if err != nil || !reflect.DeepEqual(got, []string{"q1"}) {
		t.Fatalf("only current authored questions should be restored: %v, %v", got, err)
	}
	if want := []string{"student-1", "course-1", "lesson-1"}; !reflect.DeepEqual(f.scope, want) {
		t.Fatalf("scope = %v, want %v", f.scope, want)
	}
	if err := service.AddInteractiveAnswers(ctx, student, "course-1", "lesson-1", []string{"q2", "retired"}); !errors.Is(err, ErrInvalidInput) || len(f.writes) != 0 {
		t.Fatalf("batch with retired ID should not be stored: %v, %v", err, f.writes)
	}
	if err := service.AddInteractiveAnswers(ctx, student, "course-1", "lesson-1", []string{"q2"}); err != nil || !reflect.DeepEqual(f.writes, [][]string{{"q2"}}) {
		t.Fatalf("expected exactly the valid additional ID: %v, %v", err, f.writes)
	}
}
