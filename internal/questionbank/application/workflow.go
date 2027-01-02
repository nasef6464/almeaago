package application

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// WorkflowResult is the outcome of a workflow transition. AuthorNotified
// is true only when a rejection notification actually reached the author,
// so callers never claim a notification that did not happen.
type WorkflowResult struct {
	Question       question.Question
	AuthorNotified bool
}

func (s *Service) SetWorkflow(ctx context.Context, actor identity.User, questionID string, input WorkflowInput) (question.Question, error) {
	result, err := s.SetWorkflowResult(ctx, actor, questionID, input)
	return result.Question, err
}

func (s *Service) SetWorkflowResult(ctx context.Context, actor identity.User, questionID string, input WorkflowInput) (WorkflowResult, error) {
	questionID = strings.TrimSpace(questionID)
	input.ReviewerNotes = strings.TrimSpace(input.ReviewerNotes)
	if !validUUID(questionID) || input.ExpectedCurrentVersion < 1 || !question.ValidWorkflowStatus(input.Status) || utf8.RuneCountInString(input.ReviewerNotes) > 4000 {
		return WorkflowResult{}, ErrInvalidInput
	}
	// No reviewer role may reject silently: the author must be told what
	// to fix, whether the reviewer is a platform admin, a school manager
	// or the assigned reviewer.
	if input.Status == question.WorkflowRejected && input.ReviewerNotes == "" {
		return WorkflowResult{}, ErrReviewNotesRequired
	}
	current, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return WorkflowResult{}, err
	}
	if current.WorkflowStatus == question.WorkflowArchived {
		return WorkflowResult{}, ErrWorkflow
	}
	isManager, err := s.requireRowAccess(ctx, actor, current)
	if err != nil {
		return WorkflowResult{}, err
	}
	// Validate exactly the editorial revision requested by this authorized actor.
	// The repository repeats the check under lock to reject concurrent edits.
	if current.CurrentVersion != input.ExpectedCurrentVersion {
		return WorkflowResult{}, ErrVersionConflict
	}
	var row question.Question
	switch {
	case isManager:
		if !validAdminTransition(current.WorkflowStatus, input.Status) {
			return WorkflowResult{}, ErrWorkflow
		}
		if input.Status == question.WorkflowApproved || input.Status == question.WorkflowPendingReview {
			if err := validatePublishable(current); err != nil {
				return WorkflowResult{}, err
			}
		}
		if input.Status == question.WorkflowApproved {
			if err := s.validateApprovalMath(ctx, current); err != nil {
				return WorkflowResult{}, err
			}
		}
		row, err = s.repo.SetWorkflow(ctx, actor.ID, questionID, input.ExpectedCurrentVersion, current.WorkflowStatus, input.Status, input.ReviewerNotes)
	case current.AssignedReviewerID == actor.ID && !canEdit(actor, current):
		if current.WorkflowStatus != question.WorkflowPendingReview || (input.Status != question.WorkflowApproved && input.Status != question.WorkflowRejected) {
			return WorkflowResult{}, ErrWorkflow
		}
		if input.Status == question.WorkflowApproved {
			if err := validatePublishable(current); err != nil {
				return WorkflowResult{}, err
			}
			if err := s.validateApprovalMath(ctx, current); err != nil {
				return WorkflowResult{}, err
			}
		}
		row, err = s.repo.SetWorkflow(ctx, actor.ID, questionID, input.ExpectedCurrentVersion, current.WorkflowStatus, input.Status, input.ReviewerNotes)
	default:
		allowed := (current.WorkflowStatus == question.WorkflowDraft || current.WorkflowStatus == question.WorkflowRejected) && input.Status == question.WorkflowPendingReview
		allowed = allowed || (current.WorkflowStatus == question.WorkflowPendingReview && input.Status == question.WorkflowDraft)
		if !allowed {
			return WorkflowResult{}, ErrWorkflow
		}
		if input.Status == question.WorkflowPendingReview {
			if err := validatePublishable(current); err != nil {
				return WorkflowResult{}, err
			}
		}
		row, err = s.repo.SetWorkflow(ctx, actor.ID, questionID, input.ExpectedCurrentVersion, current.WorkflowStatus, input.Status, input.ReviewerNotes)
	}
	if errors.Is(err, question.ErrVersionConflict) {
		return WorkflowResult{}, ErrVersionConflict
	}
	if errors.Is(err, question.ErrWorkflowTransition) {
		return WorkflowResult{}, ErrWorkflow
	}
	if err != nil {
		return WorkflowResult{}, err
	}
	result := WorkflowResult{Question: row}
	if input.Status != question.WorkflowRejected {
		return result, nil
	}
	return s.notifyRejectionAuthor(ctx, row, input.ReviewerNotes)
}

func (s *Service) validateApprovalMath(ctx context.Context, row question.Question) error {
	if s.mathValidator == nil {
		return nil
	}
	// An unavailable or unexpected validator result is never approval.
	if err := s.mathValidator.ValidateApprovalMath(ctx, row); err != nil {
		if errors.Is(err, ErrMathReviewRequired) {
			return err
		}
		return ErrMathCheckUnavailable
	}
	return nil
}

func validAdminTransition(from, to question.WorkflowStatus) bool {
	switch from {
	case question.WorkflowDraft, question.WorkflowRejected:
		return to == question.WorkflowPendingReview || to == question.WorkflowArchived
	case question.WorkflowPendingReview:
		return to == question.WorkflowApproved || to == question.WorkflowRejected || to == question.WorkflowDraft || to == question.WorkflowArchived
	case question.WorkflowApproved:
		return to == question.WorkflowRejected || to == question.WorkflowArchived
	default:
		return false
	}
}

func validatePublishable(row question.Question) error {
	v := row.Version
	if v.QuestionType != question.QuestionEssay && v.CorrectOptionIndex == nil {
		return ErrInvalidInput
	}
	presentation, err := question.ParseLearnerPresentation(v.SourceMeta)
	if err != nil {
		return ErrInvalidInput
	}
	// Duplicate choices warn at authoring/import; approval preserves the
	// source exactly (book exception), so it is not a publish blocker.
	_ = presentation
	// Existing approved revisions remain readable and pinned attempts are not
	// changed. Newly reviewed binary items need exact persisted positions.
	if v.QuestionType == question.QuestionTrueFalse {
		if len(row.Options) != 2 || v.CorrectOptionIndex == nil || *v.CorrectOptionIndex < 0 || *v.CorrectOptionIndex > 1 ||
			row.Options[0].Index == row.Options[1].Index ||
			row.Options[0].Index < 0 || row.Options[0].Index > 1 || row.Options[1].Index < 0 || row.Options[1].Index > 1 ||
			(v.OptionsEmbeddedInImage && embeddedOptionTextCount(v.AIContext) > 2) {
			return ErrInvalidInput
		}
	}
	if v.ImageAssetID != "" && strings.TrimSpace(v.Explanation) == "" {
		return ErrInvalidInput
	}
	if v.OptionsEmbeddedInImage {
		count := len(row.Options)
		if count == 0 {
			count = embeddedOptionTextCount(v.AIContext)
		}
		if count < 2 || v.CorrectOptionIndex == nil || *v.CorrectOptionIndex < 0 || *v.CorrectOptionIndex >= count {
			return ErrInvalidInput
		}
	}
	return nil
}
