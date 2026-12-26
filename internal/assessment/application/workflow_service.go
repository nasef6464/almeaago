package application

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func validTransition(from, to assessment.WorkflowStatus, admin bool) bool {
	if admin {
		switch from {
		case assessment.WorkflowDraft, assessment.WorkflowRejected:
			return to == assessment.WorkflowPendingReview || to == assessment.WorkflowArchived
		case assessment.WorkflowPendingReview:
			return to == assessment.WorkflowApproved || to == assessment.WorkflowRejected || to == assessment.WorkflowDraft || to == assessment.WorkflowArchived
		case assessment.WorkflowApproved:
			return to == assessment.WorkflowDraft || to == assessment.WorkflowArchived
		}
	}
	return (from == assessment.WorkflowDraft || from == assessment.WorkflowRejected) && to == assessment.WorkflowPendingReview || from == assessment.WorkflowPendingReview && to == assessment.WorkflowDraft
}

// WorkflowResult is the outcome of a workflow transition. AuthorNotified
// is true only when a rejection notification actually reached the author,
// so callers never claim a notification that did not happen.
type WorkflowResult struct {
	Assessment     assessment.Assessment
	AuthorNotified bool
}

func (s *Service) SetWorkflow(ctx context.Context, actor identity.User, id string, rev int, to assessment.WorkflowStatus, notes string) (assessment.Assessment, error) {
	result, err := s.SetWorkflowResult(ctx, actor, id, rev, to, notes)
	return result.Assessment, err
}

func (s *Service) SetWorkflowResult(ctx context.Context, actor identity.User, id string, rev int, to assessment.WorkflowStatus, notes string) (WorkflowResult, error) {
	id = strings.TrimSpace(id)
	if !validUUID(id) || rev < 1 || !assessment.ValidWorkflowStatus(to) || utf8.RuneCountInString(strings.TrimSpace(notes)) > 4000 {
		return WorkflowResult{}, ErrInvalidInput
	}
	a, err := s.Get(ctx, actor, id)
	if err != nil {
		return WorkflowResult{}, err
	}
	// School-bound personal drafts are published directly to selected classes,
	// never by the generic platform approval workflow.
	if a.SchoolDraftSchoolID != "" && a.WorkflowStatus == assessment.WorkflowDraft && to == assessment.WorkflowPendingReview {
		return WorkflowResult{}, ErrWorkflow
	}
	admin := actor.HasRole(identity.RoleAdmin)
	if !admin && a.OwnerType == assessment.OwnerSchool {
		ok, err := s.canManageSchool(ctx, actor, a.OwnerSchoolID)
		if err != nil {
			return WorkflowResult{}, err
		}
		admin = ok
	}
	if !validTransition(a.WorkflowStatus, to, admin) {
		return WorkflowResult{}, ErrWorkflow
	}
	if to == assessment.WorkflowApproved && !admin {
		return WorkflowResult{}, ErrForbidden
	}
	if to == assessment.WorkflowRejected && strings.TrimSpace(notes) == "" {
		return WorkflowResult{}, ErrReviewNotesRequired
	}
	if (to == assessment.WorkflowPendingReview || to == assessment.WorkflowApproved) && len(a.Questions) == 0 {
		return WorkflowResult{}, ErrQuestionsRequired
	}
	if to == assessment.WorkflowPendingReview || to == assessment.WorkflowApproved {
		if a.Revision != rev {
			return WorkflowResult{}, assessment.ErrConflict
		}
		if err := validateFullQudratShape(a); err != nil {
			return WorkflowResult{}, err
		}
	}
	updated, err := s.repo.SetWorkflow(ctx, actor.ID, id, rev, to, strings.TrimSpace(notes))
	if err != nil {
		return WorkflowResult{}, err
	}
	result := WorkflowResult{Assessment: updated}
	if to != assessment.WorkflowRejected {
		return result, nil
	}
	return s.notifyRejectionAuthor(ctx, updated, strings.TrimSpace(notes))
}

// notifyRejectionAuthor sends the single in-app rejection notification to
// the author only. The idempotency key binds assessment and revision, so
// resending after a delivery failure reuses the first notification if one
// was actually created and never duplicates it.
func (s *Service) notifyRejectionAuthor(ctx context.Context, a assessment.Assessment, notes string) (WorkflowResult, error) {
	result := WorkflowResult{Assessment: a}
	if s.notifier == nil {
		return result, nil
	}
	authorID := assessmentAuthorID(a)
	if authorID == "" {
		return result, nil
	}
	notified, err := s.notifier.NotifyAssessmentAuthor(
		ctx, authorID,
		fmt.Sprintf("assessment-review-rejected:%s:%d", a.ID, a.Revision),
		"رُفض اختبارك في المراجعة",
		rejectionNotificationBody(a.Version.Title, notes),
	)
	if err != nil {
		return result, fmt.Errorf("%w: %v", ErrAuthorNotification, err)
	}
	result.AuthorNotified = notified
	return result, nil
}

// ResendRejectionNotification retries only the author notification for an
// already-rejected assessment, without repeating the rejection. Only a
// reviewer who could reject (platform admin or school manager) may resend.
func (s *Service) ResendRejectionNotification(ctx context.Context, actor identity.User, id string) (WorkflowResult, error) {
	id = strings.TrimSpace(id)
	if !validUUID(id) {
		return WorkflowResult{}, ErrInvalidInput
	}
	a, err := s.Get(ctx, actor, id)
	if err != nil {
		return WorkflowResult{}, err
	}
	admin := actor.HasRole(identity.RoleAdmin)
	if !admin && a.OwnerType == assessment.OwnerSchool {
		ok, err := s.canManageSchool(ctx, actor, a.OwnerSchoolID)
		if err != nil {
			return WorkflowResult{}, err
		}
		admin = ok
	}
	if !admin {
		return WorkflowResult{}, ErrForbidden
	}
	if a.WorkflowStatus != assessment.WorkflowRejected || strings.TrimSpace(a.ReviewerNotes) == "" {
		return WorkflowResult{}, ErrWorkflow
	}
	return s.notifyRejectionAuthor(ctx, a, strings.TrimSpace(a.ReviewerNotes))
}

// assessmentAuthorID resolves the single author a rejection notification
// belongs to: whoever created the assessment, falling back to the owning
// teacher, then the assigned teacher. Nobody else receives the notes.
func assessmentAuthorID(a assessment.Assessment) string {
	for _, id := range []string{a.CreatedBy, a.OwnerUserID, a.AssignedTeacherID} {
		if strings.TrimSpace(id) != "" {
			return strings.TrimSpace(id)
		}
	}
	return ""
}

// rejectionNotificationBody fits the stored notification body limit (4000
// characters); the full notes always remain readable in the editor.
func rejectionNotificationBody(title, notes string) string {
	body := fmt.Sprintf("رُفض اختبار «%s» في المراجعة.\nملاحظات المراجع: %s\nعدّل الاختبار بناءً على الملاحظات ثم أعد إرساله للمراجعة.", title, notes)
	if runes := []rune(body); len(runes) > 4000 {
		body = string(runes[:3999]) + "…"
	}
	return body
}
