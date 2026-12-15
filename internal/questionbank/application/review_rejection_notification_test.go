package application

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type fakeQuestionNotifier struct {
	calls []struct{ authorID, key, title, body string }
	err   error
}

func (f *fakeQuestionNotifier) NotifyAuthor(_ context.Context, authorUserID, idempotencyKey, title, body string) (bool, error) {
	f.calls = append(f.calls, struct{ authorID, key, title, body string }{authorUserID, idempotencyKey, title, body})
	if f.err != nil {
		return false, f.err
	}
	return true, nil
}

const (
	rejectQuestionID = "11111111-1111-4111-8111-111111111111"
	rejectAuthorID   = "22222222-2222-4222-8222-222222222222"
)

var rejectUpdatedAt = time.Date(2026, 12, 15, 10, 30, 0, 123456789, time.UTC)

func pendingQuestion() question.Question {
	correct := 1
	return question.Question{
		ID: rejectQuestionID, QuestionCode: "Q-REJ-1", CurrentVersion: 2,
		WorkflowStatus: question.WorkflowPendingReview, OwnerType: question.OwnerTeacher,
		OwnerID: rejectAuthorID, CreatedBy: rejectAuthorID, AssignedTeacherID: rejectAuthorID,
		PathID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", SubjectID: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
		UpdatedAt: rejectUpdatedAt,
		Version: question.QuestionVersion{
			Version: 2, QuestionType: question.QuestionMCQ, TextContent: "ما ناتج ٢+٢؟",
			CorrectOptionIndex: &correct,
		},
	}
}

// Rejecting without reviewer notes must be refused for every reviewer role
// (platform admin, school manager, assigned reviewer) before any write.
func TestRejectQuestionWithoutNotesRefusedForAllRoles(t *testing.T) {
	adminRepo := &repoStub{current: pendingQuestion()}
	adminSvc := NewService(adminRepo)
	if _, err := adminSvc.SetWorkflowResult(context.Background(), actor(identity.RoleAdmin), rejectQuestionID, WorkflowInput{
		ExpectedCurrentVersion: 2, Status: question.WorkflowRejected, ReviewerNotes: "  ",
	}); !errors.Is(err, ErrReviewNotesRequired) {
		t.Fatalf("admin reject without notes: expected ErrReviewNotesRequired, got %v", err)
	}
	if adminRepo.workflowCall {
		t.Fatal("repository write must not run when rejection notes are missing")
	}

	schoolQ := pendingQuestion()
	schoolQ.OwnerType = question.OwnerSchool
	schoolQ.OwnerID = "33333333-3333-4333-8333-333333333333"
	schoolRepo := &schoolRepoStub{repoStub: repoStub{current: schoolQ}, allowedSchoolID: schoolQ.OwnerID}
	schoolSvc := NewService(schoolRepo)
	supervisor := identity.User{ID: "supervisor-1", Roles: []identity.Role{identity.RoleSupervisor}}
	if _, err := schoolSvc.SetWorkflowResult(context.Background(), supervisor, rejectQuestionID, WorkflowInput{
		ExpectedCurrentVersion: 2, Status: question.WorkflowRejected,
	}); !errors.Is(err, ErrReviewNotesRequired) {
		t.Fatalf("supervisor reject without notes: expected ErrReviewNotesRequired, got %v", err)
	}
	if schoolRepo.workflowCall {
		t.Fatal("repository write must not run for supervisor rejection without notes")
	}

	reviewerQ := pendingQuestion()
	reviewerQ.AssignedReviewerID = "reviewer-1"
	reviewerRepo := &repoStub{current: reviewerQ}
	reviewerSvc := NewServiceWithAuthorScope(reviewerRepo, scopeStub{allowed: true})
	reviewer := identity.User{ID: "reviewer-1", Roles: []identity.Role{identity.RoleTeacher}}
	if _, err := reviewerSvc.SetWorkflowResult(context.Background(), reviewer, rejectQuestionID, WorkflowInput{
		ExpectedCurrentVersion: 2, Status: question.WorkflowRejected,
	}); !errors.Is(err, ErrReviewNotesRequired) {
		t.Fatalf("assigned reviewer reject without notes: expected ErrReviewNotesRequired, got %v", err)
	}
	if reviewerRepo.workflowCall {
		t.Fatal("repository write must not run for reviewer rejection without notes")
	}
}

// Rejecting with notes sends exactly one notification to the author, keyed
// by question id and updatedAt because the question version does not change
// on a workflow transition.
func TestRejectQuestionWithNotesNotifiesAuthor(t *testing.T) {
	notifier := &fakeQuestionNotifier{}
	repo := &repoStub{current: pendingQuestion()}
	svc := NewService(repo).WithAuthorNotifier(notifier)
	result, err := svc.SetWorkflowResult(context.Background(), actor(identity.RoleAdmin), rejectQuestionID, WorkflowInput{
		ExpectedCurrentVersion: 2, Status: question.WorkflowRejected, ReviewerNotes: "وضّح صياغة السؤال",
	})
	if err != nil {
		t.Fatal(err)
	}
	if !result.AuthorNotified || result.Question.WorkflowStatus != question.WorkflowRejected {
		t.Fatalf("expected notified rejection, got notified=%t status=%s", result.AuthorNotified, result.Question.WorkflowStatus)
	}
	if len(notifier.calls) != 1 {
		t.Fatalf("expected exactly one notification, got %d", len(notifier.calls))
	}
	call := notifier.calls[0]
	if call.authorID != rejectAuthorID {
		t.Fatalf("notification must go to the author only, got %q", call.authorID)
	}
	wantKey := "question:" + rejectQuestionID + ":" + rejectUpdatedAt.Format(time.RFC3339Nano)
	if call.key != wantKey {
		t.Fatalf("idempotency key = %q, want %q", call.key, wantKey)
	}
	if !strings.Contains(call.body, "وضّح صياغة السؤال") || !strings.Contains(call.body, "Q-REJ-1") {
		t.Fatalf("notification body must carry code and notes, got %q", call.body)
	}
	if len([]rune(call.body)) > 4000 {
		t.Fatalf("notification body over limit: %d", len([]rune(call.body)))
	}
}

// A notification failure after the rejection is saved is surfaced with the
// saved question, never claimed as delivered.
func TestRejectQuestionNotificationFailureSurfacedWithSavedQuestion(t *testing.T) {
	notifier := &fakeQuestionNotifier{err: errors.New("inbox unavailable")}
	repo := &repoStub{current: pendingQuestion()}
	svc := NewService(repo).WithAuthorNotifier(notifier)
	result, err := svc.SetWorkflowResult(context.Background(), actor(identity.RoleAdmin), rejectQuestionID, WorkflowInput{
		ExpectedCurrentVersion: 2, Status: question.WorkflowRejected, ReviewerNotes: "ملاحظات",
	})
	if !errors.Is(err, ErrAuthorNotification) {
		t.Fatalf("expected ErrAuthorNotification, got %v", err)
	}
	if result.AuthorNotified {
		t.Fatal("failed notification must not be reported as sent")
	}
	if result.Question.WorkflowStatus != question.WorkflowRejected {
		t.Fatalf("saved rejection must be returned, got status %s", result.Question.WorkflowStatus)
	}
}

// Approvals never notify, and an authorless rejection does not claim one.
func TestApproveAndAuthorlessRejectQuestionDoNotNotify(t *testing.T) {
	notifier := &fakeQuestionNotifier{}
	repo := &repoStub{current: pendingQuestion()}
	svc := NewService(repo).WithAuthorNotifier(notifier)
	if _, err := svc.SetWorkflowResult(context.Background(), actor(identity.RoleAdmin), rejectQuestionID, WorkflowInput{
		ExpectedCurrentVersion: 2, Status: question.WorkflowApproved,
	}); err != nil {
		t.Fatal(err)
	}
	if len(notifier.calls) != 0 {
		t.Fatalf("approval must not notify, got %d calls", len(notifier.calls))
	}

	authorless := pendingQuestion()
	authorless.CreatedBy, authorless.AssignedTeacherID, authorless.OwnerID = "", "", ""
	authorless.OwnerType = question.OwnerPlatform
	repo2 := &repoStub{current: authorless}
	svc2 := NewService(repo2).WithAuthorNotifier(notifier)
	result, err := svc2.SetWorkflowResult(context.Background(), actor(identity.RoleAdmin), rejectQuestionID, WorkflowInput{
		ExpectedCurrentVersion: 2, Status: question.WorkflowRejected, ReviewerNotes: "ملاحظات",
	})
	if err != nil {
		t.Fatal(err)
	}
	if result.AuthorNotified || len(notifier.calls) != 0 {
		t.Fatalf("authorless rejection must not claim notification: notified=%t calls=%d", result.AuthorNotified, len(notifier.calls))
	}
}

// Long Arabic notes within the 4000-character limit must be accepted;
// counting bytes would reject them before saving.
func TestRejectQuestionLongArabicNotesAccepted(t *testing.T) {
	notifier := &fakeQuestionNotifier{}
	repo := &repoStub{current: pendingQuestion()}
	svc := NewService(repo).WithAuthorNotifier(notifier)
	notes := strings.Repeat("راجع صياغة السؤال ووضّح المطلوب للطالب. ", 60)
	result, err := svc.SetWorkflowResult(context.Background(), actor(identity.RoleAdmin), rejectQuestionID, WorkflowInput{
		ExpectedCurrentVersion: 2, Status: question.WorkflowRejected, ReviewerNotes: notes,
	})
	if err != nil {
		t.Fatalf("long arabic notes within character limit rejected: %v", err)
	}
	if !result.AuthorNotified || len(notifier.calls) != 1 {
		t.Fatalf("expected one delivered notification, notified=%t calls=%d", result.AuthorNotified, len(notifier.calls))
	}
	if len([]rune(notifier.calls[0].body)) > 4000 {
		t.Fatalf("notification body over character limit: %d", len([]rune(notifier.calls[0].body)))
	}
}
