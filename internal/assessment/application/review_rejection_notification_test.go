package application

import (
	"context"
	"errors"
	"strings"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

type fakeRejectionNotifier struct {
	calls []struct {
		authorID, key, title, body string
	}
	err       error
	delivered bool
}

func (f *fakeRejectionNotifier) NotifyAssessmentAuthor(
	_ context.Context, authorUserID, idempotencyKey, title, body string,
) (bool, error) {
	f.calls = append(f.calls, struct{ authorID, key, title, body string }{authorUserID, idempotencyKey, title, body})
	if f.err != nil {
		return false, f.err
	}
	return f.delivered, nil
}

const (
	rejectionExamID   = "00000000-0000-4000-8000-000000000013"
	rejectionAuthorID = "00000000-0000-4000-8000-0000000000c1"
)

func rejectionService(notifier *fakeRejectionNotifier, item assessment.Assessment) *Service {
	return NewService(&stubRepo{item: item}).WithAuthorNotifier(notifier)
}

func pendingExam() assessment.Assessment {
	return assessment.Assessment{
		ID: rejectionExamID, OwnerType: assessment.OwnerSchool,
		OwnerSchoolID:  "00000000-0000-4000-8000-0000000000d1",
		CreatedBy:      rejectionAuthorID,
		WorkflowStatus: assessment.WorkflowPendingReview, Revision: 3,
		Version:   assessment.Version{Title: "اختبار الكسور"},
		Questions: []assessment.QuestionPlacement{{QuestionID: "00000000-0000-4000-8000-000000000020", QuestionVersion: 1, Points: 1}},
	}
}

// Rejecting with notes must send exactly one in-app notification to the
// author (created_by) carrying the notes, keyed idempotently by the
// assessment and the revision the rejection produced.
func TestRejectingAssessmentNotifiesAuthorOnly(t *testing.T) {
	notifier := &fakeRejectionNotifier{delivered: true}
	s := rejectionService(notifier, pendingExam())
	result, err := s.SetWorkflowResult(context.Background(), admin(), rejectionExamID, 3, assessment.WorkflowRejected, "راجع صياغة السؤال الثاني")
	if err != nil {
		t.Fatal(err)
	}
	if !result.AuthorNotified {
		t.Fatal("rejection must report the author was notified")
	}
	if len(notifier.calls) != 1 {
		t.Fatalf("expected exactly one notification, got %d", len(notifier.calls))
	}
	call := notifier.calls[0]
	if call.authorID != rejectionAuthorID {
		t.Fatalf("notification must go to the author only, got %q", call.authorID)
	}
	if !strings.Contains(call.key, rejectionExamID) || !strings.HasSuffix(call.key, ":3") {
		t.Fatalf("idempotency key must bind assessment and resulting revision, got %q", call.key)
	}
	if !strings.Contains(call.body, "راجع صياغة السؤال الثاني") || !strings.Contains(call.body, "اختبار الكسور") {
		t.Fatalf("notification body must carry title and reviewer notes, got %q", call.body)
	}
	if len([]rune(call.body)) > 4000 || len([]rune(call.title)) > 220 {
		t.Fatalf("notification exceeds stored limits: title=%d body=%d", len([]rune(call.title)), len([]rune(call.body)))
	}
}

// Other transitions never notify, and a rejection with no identifiable
// author succeeds without claiming a notification was sent.
func TestNonRejectionAndAuthorlessRejectionDoNotNotify(t *testing.T) {
	notifier := &fakeRejectionNotifier{delivered: true}
	s := rejectionService(notifier, pendingExam())
	if _, err := s.SetWorkflowResult(context.Background(), admin(), rejectionExamID, 3, assessment.WorkflowApproved, ""); err != nil {
		t.Fatal(err)
	}
	if len(notifier.calls) != 0 {
		t.Fatalf("approval must not notify, got %d calls", len(notifier.calls))
	}

	authorless := pendingExam()
	authorless.CreatedBy = ""
	s = rejectionService(notifier, authorless)
	result, err := s.SetWorkflowResult(context.Background(), admin(), rejectionExamID, 3, assessment.WorkflowRejected, "ملاحظات")
	if err != nil {
		t.Fatal(err)
	}
	if result.AuthorNotified || len(notifier.calls) != 0 {
		t.Fatalf("authorless rejection must not claim notification: notified=%t calls=%d", result.AuthorNotified, len(notifier.calls))
	}
}

// A notification failure is surfaced, never silently claimed as sent.
func TestRejectionNotificationFailureIsSurfaced(t *testing.T) {
	notifier := &fakeRejectionNotifier{err: errors.New("inbox unavailable")}
	s := rejectionService(notifier, pendingExam())
	result, err := s.SetWorkflowResult(context.Background(), admin(), rejectionExamID, 3, assessment.WorkflowRejected, "ملاحظات")
	if !errors.Is(err, ErrAuthorNotification) {
		t.Fatalf("expected ErrAuthorNotification, got %v", err)
	}
	if result.AuthorNotified {
		t.Fatal("failed notification must not be reported as sent")
	}
}

// A long Arabic reviewer note within the 4000-character limit must be
// accepted and notified; byte counting would reject it before saving.
func TestLongArabicRejectionNotesAcceptedAndNotified(t *testing.T) {
	notifier := &fakeRejectionNotifier{delivered: true}
	s := rejectionService(notifier, pendingExam())
	notes := strings.Repeat("راجع صياغة السؤال ووضّح المطلوب للطالب. ", 60)
	result, err := s.SetWorkflowResult(context.Background(), admin(), rejectionExamID, 3, assessment.WorkflowRejected, notes)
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

// When notification delivery failed after the rejection was saved, the
// reviewer can resend the notification alone, without rejecting again,
// and the resend reuses the same idempotency key.
func TestResendRejectionNotificationWithoutRejectingAgain(t *testing.T) {
	notifier := &fakeRejectionNotifier{err: errors.New("inbox unavailable")}
	rejected := pendingExam()
	rejected.WorkflowStatus = assessment.WorkflowRejected
	rejected.ReviewerNotes = "راجع صياغة السؤال الثاني"
	s := rejectionService(notifier, rejected)
	if _, err := s.ResendRejectionNotification(context.Background(), admin(), rejectionExamID); !errors.Is(err, ErrAuthorNotification) {
		t.Fatalf("failed resend must surface ErrAuthorNotification, got %v", err)
	}
	notifier.err = nil
	notifier.delivered = true
	result, err := s.ResendRejectionNotification(context.Background(), admin(), rejectionExamID)
	if err != nil {
		t.Fatal(err)
	}
	if !result.AuthorNotified || len(notifier.calls) != 2 {
		t.Fatalf("resend must deliver once more: notified=%t calls=%d", result.AuthorNotified, len(notifier.calls))
	}
	if notifier.calls[0].key != notifier.calls[1].key {
		t.Fatalf("resend must reuse idempotency key: %q vs %q", notifier.calls[0].key, notifier.calls[1].key)
	}
	// A non-rejected assessment has nothing to resend.
	s = rejectionService(notifier, pendingExam())
	if _, err := s.ResendRejectionNotification(context.Background(), admin(), rejectionExamID); !errors.Is(err, ErrWorkflow) {
		t.Fatalf("resend before rejection must be ErrWorkflow, got %v", err)
	}
}
