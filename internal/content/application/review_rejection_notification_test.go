package application

import (
	"context"
	"errors"
	"strings"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type fakeContentNotifier struct {
	calls []struct{ authorID, key, title, body string }
	err   error
}

func (f *fakeContentNotifier) NotifyAuthor(_ context.Context, authorUserID, idempotencyKey, title, body string) (bool, error) {
	f.calls = append(f.calls, struct{ authorID, key, title, body string }{authorUserID, idempotencyKey, title, body})
	if f.err != nil {
		return false, f.err
	}
	return true, nil
}

type workflowRepoStub struct {
	repoStub
	lesson  content.Lesson
	library content.LibraryItem
	writes  int
}

func (r *workflowRepoStub) SetCourseWorkflow(_ context.Context, _ string, _ string, _ int, status content.WorkflowStatus, notes string) (content.Course, error) {
	r.writes++
	row := r.course
	row.WorkflowStatus = status
	row.ReviewerNotes = notes
	row.Revision++
	return row, nil
}

func (r *workflowRepoStub) GetLesson(context.Context, string) (content.Lesson, error) {
	return r.lesson, nil
}

func (r *workflowRepoStub) SetLessonWorkflow(_ context.Context, _ string, _ string, _ int, status content.WorkflowStatus, notes string) (content.Lesson, error) {
	r.writes++
	row := r.lesson
	row.WorkflowStatus = status
	row.ReviewerNotes = notes
	row.Revision++
	return row, nil
}

func (r *workflowRepoStub) GetLibraryItem(context.Context, string) (content.LibraryItem, error) {
	return r.library, nil
}

func (r *workflowRepoStub) SetLibraryWorkflow(_ context.Context, _ string, _ string, _ int, status content.WorkflowStatus, notes string) (content.LibraryItem, error) {
	r.writes++
	row := r.library
	row.WorkflowStatus = status
	row.ReviewerNotes = notes
	row.Revision++
	return row, nil
}

const contentAuthorID = "author-9"

func pendingContentRepo() *workflowRepoStub {
	repo := &workflowRepoStub{}
	repo.course = content.Course{
		ID: "course-1", Title: "دورة الكسور", PathID: "path-1", SubjectID: "subject-1",
		OwnerType: content.OwnerTeacher, OwnerUserID: contentAuthorID, CreatedBy: contentAuthorID,
		AssignedTeacherID: contentAuthorID, WorkflowStatus: content.WorkflowPendingReview, Revision: 3,
	}
	repo.lesson = content.Lesson{
		ID: "lesson-1", Title: "درس الجمع", PathID: "path-1", SubjectID: "subject-1",
		OwnerType: content.OwnerTeacher, OwnerUserID: contentAuthorID, CreatedBy: contentAuthorID,
		AssignedTeacherID: contentAuthorID, WorkflowStatus: content.WorkflowPendingReview, Revision: 2,
	}
	repo.library = content.LibraryItem{
		ID: "library-1", Title: "ملف تدريبات", PathID: "path-1", SubjectID: "subject-1",
		OwnerType: content.OwnerTeacher, OwnerUserID: contentAuthorID, CreatedBy: contentAuthorID,
		AssignedTeacherID: contentAuthorID, WorkflowStatus: content.WorkflowPendingReview, Revision: 5,
	}
	return repo
}

// Rejecting a course, lesson or library item without reviewer notes must be
// refused before any write, whoever asks.
func TestRejectContentWithoutNotesRefused(t *testing.T) {
	repo := pendingContentRepo()
	svc := NewService(repo).WithAuthorNotifier(&fakeContentNotifier{})
	admin := staffActor(identity.RoleAdmin)
	input := WorkflowInput{ExpectedRevision: 3, Status: content.WorkflowRejected, ReviewerNotes: " "}
	if _, err := svc.SetCourseWorkflowResult(context.Background(), admin, "course-1", input); !errors.Is(err, ErrReviewNotesRequired) {
		t.Fatalf("course reject without notes: expected ErrReviewNotesRequired, got %v", err)
	}
	input.ExpectedRevision = 2
	if _, err := svc.SetLessonWorkflowResult(context.Background(), admin, "lesson-1", input); !errors.Is(err, ErrReviewNotesRequired) {
		t.Fatalf("lesson reject without notes: expected ErrReviewNotesRequired, got %v", err)
	}
	input.ExpectedRevision = 5
	if _, err := svc.SetLibraryWorkflowResult(context.Background(), admin, "library-1", input); !errors.Is(err, ErrReviewNotesRequired) {
		t.Fatalf("library reject without notes: expected ErrReviewNotesRequired, got %v", err)
	}
	if repo.writes != 0 {
		t.Fatalf("repository writes must not run without rejection notes, got %d", repo.writes)
	}
}

// Rejecting with notes notifies the author once per entity, keyed by the
// entity and the revision the rejection produced.
func TestRejectContentWithNotesNotifiesAuthor(t *testing.T) {
	notifier := &fakeContentNotifier{}
	repo := pendingContentRepo()
	svc := NewService(repo).WithAuthorNotifier(notifier)
	admin := staffActor(identity.RoleAdmin)

	course, err := svc.SetCourseWorkflowResult(context.Background(), admin, "course-1", WorkflowInput{
		ExpectedRevision: 3, Status: content.WorkflowRejected, ReviewerNotes: "أضف أهداف الدورة",
	})
	if err != nil {
		t.Fatal(err)
	}
	lesson, err := svc.SetLessonWorkflowResult(context.Background(), admin, "lesson-1", WorkflowInput{
		ExpectedRevision: 2, Status: content.WorkflowRejected, ReviewerNotes: "راجع مثال الدرس",
	})
	if err != nil {
		t.Fatal(err)
	}
	library, err := svc.SetLibraryWorkflowResult(context.Background(), admin, "library-1", WorkflowInput{
		ExpectedRevision: 5, Status: content.WorkflowRejected, ReviewerNotes: "حدّث ملف التدريبات",
	})
	if err != nil {
		t.Fatal(err)
	}
	if !course.AuthorNotified || !lesson.AuthorNotified || !library.AuthorNotified {
		t.Fatalf("all rejections must report author notified: %+v %+v %+v", course, lesson, library)
	}
	if len(notifier.calls) != 3 {
		t.Fatalf("expected three notifications, got %d", len(notifier.calls))
	}
	wantKeys := []string{"course:course-1:4", "lesson:lesson-1:3", "library:library-1:6"}
	wantNotes := []string{"أضف أهداف الدورة", "راجع مثال الدرس", "حدّث ملف التدريبات"}
	for i, call := range notifier.calls {
		if call.authorID != contentAuthorID {
			t.Fatalf("call %d must go to the author only, got %q", i, call.authorID)
		}
		if call.key != wantKeys[i] {
			t.Fatalf("call %d key = %q, want %q", i, call.key, wantKeys[i])
		}
		if !strings.Contains(call.body, wantNotes[i]) {
			t.Fatalf("call %d body must carry reviewer notes, got %q", i, call.body)
		}
		if len([]rune(call.body)) > 4000 {
			t.Fatalf("call %d body over limit", i)
		}
	}
}

// A notification failure after saving is surfaced with the saved entity.
func TestRejectContentNotificationFailureSurfacedWithSavedEntity(t *testing.T) {
	notifier := &fakeContentNotifier{err: errors.New("inbox unavailable")}
	repo := pendingContentRepo()
	svc := NewService(repo).WithAuthorNotifier(notifier)
	result, err := svc.SetLessonWorkflowResult(context.Background(), staffActor(identity.RoleAdmin), "lesson-1", WorkflowInput{
		ExpectedRevision: 2, Status: content.WorkflowRejected, ReviewerNotes: "ملاحظات",
	})
	if !errors.Is(err, ErrAuthorNotification) {
		t.Fatalf("expected ErrAuthorNotification, got %v", err)
	}
	if result.AuthorNotified || result.Lesson.WorkflowStatus != content.WorkflowRejected {
		t.Fatalf("saved rejection must be returned without claiming notification: %+v", result)
	}
}

// Supervisor authority over platform content is not widened by this change:
// a supervisor still cannot reject course/lesson/library content.
func TestSupervisorCannotRejectContent(t *testing.T) {
	notifier := &fakeContentNotifier{}
	repo := pendingContentRepo()
	svc := NewService(repo).WithAuthorNotifier(notifier)
	supervisor := identity.User{ID: "supervisor-1", Roles: []identity.Role{identity.RoleSupervisor}}
	if _, err := svc.SetCourseWorkflowResult(context.Background(), supervisor, "course-1", WorkflowInput{
		ExpectedRevision: 3, Status: content.WorkflowRejected, ReviewerNotes: "ملاحظات",
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("supervisor course reject: expected ErrForbidden, got %v", err)
	}
	if repo.writes != 0 || len(notifier.calls) != 0 {
		t.Fatalf("supervisor rejection must not write or notify: writes=%d calls=%d", repo.writes, len(notifier.calls))
	}
}
