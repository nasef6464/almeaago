package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type mathValidatorStub struct {
	calls int
	seen  question.Question
	err   error
}

func (m *mathValidatorStub) ValidateApprovalMath(_ context.Context, q question.Question) error {
	m.calls++
	m.seen = q
	return m.err
}
func TestTrustedMathValidatorUsesExactServerRevisionAndBlocksApproval(t *testing.T) {
	q := question.Question{ID: "11111111-1111-4111-8111-111111111111", CurrentVersion: 2, WorkflowStatus: question.WorkflowPendingReview, OwnerType: question.OwnerPlatform, PathCode: "QUDRAT", Version: question.QuestionVersion{Version: 2, QuestionType: question.QuestionMCQ, TextContent: "$\\sin(س)$", CorrectOptionIndex: intPtr(0)}, Options: []question.Option{{Index: 0, Text: "١"}, {Index: 1, Text: "٢"}}}
	for _, failure := range []error{ErrMathReviewRequired, ErrMathCheckUnavailable, nil} {
		repo := &repoStub{current: q}
		validator := &mathValidatorStub{err: failure}
		svc := NewService(repo).WithApprovalMathValidator(validator)
		_, err := svc.SetWorkflow(context.Background(), actor(identity.RoleAdmin), q.ID, WorkflowInput{ExpectedCurrentVersion: 2, Status: question.WorkflowApproved})
		if !errors.Is(err, failure) || repo.workflowCall != (failure == nil) || validator.calls != 1 || validator.seen.PathCode != "QUDRAT" || validator.seen.Version.TextContent != q.Version.TextContent || validator.seen.CurrentVersion != 2 {
			t.Fatalf("validation did not fence approval: err=%v calls=%d write=%t", err, validator.calls, repo.workflowCall)
		}
	}
}
func TestTrustedMathValidatorIsNotInvokedForDraftReviewOrUnauthorizedOrStale(t *testing.T) {
	q := question.Question{ID: "11111111-1111-4111-8111-111111111111", CurrentVersion: 2, WorkflowStatus: question.WorkflowDraft, OwnerType: question.OwnerPlatform, Version: question.QuestionVersion{Version: 2, QuestionType: question.QuestionMCQ, CorrectOptionIndex: intPtr(0)}}
	repo := &repoStub{current: q}
	validator := &mathValidatorStub{err: ErrMathReviewRequired}
	svc := NewService(repo).WithApprovalMathValidator(validator)
	if _, err := svc.SetWorkflow(context.Background(), actor(identity.RoleAdmin), q.ID, WorkflowInput{ExpectedCurrentVersion: 2, Status: question.WorkflowPendingReview}); err != nil || validator.calls != 0 || !repo.workflowCall {
		t.Fatalf("draft review must remain available: %v", err)
	}
	repo.current.WorkflowStatus = question.WorkflowPendingReview
	repo.workflowCall = false
	if _, err := svc.SetWorkflow(context.Background(), actor(identity.RoleAdmin), q.ID, WorkflowInput{ExpectedCurrentVersion: 1, Status: question.WorkflowApproved}); !errors.Is(err, ErrVersionConflict) || validator.calls != 0 || repo.workflowCall {
		t.Fatalf("stale revision: %v", err)
	}
	if _, err := svc.SetWorkflow(context.Background(), actor(identity.RoleStudent), q.ID, WorkflowInput{ExpectedCurrentVersion: 2, Status: question.WorkflowApproved}); err == nil || validator.calls != 0 || repo.workflowCall {
		t.Fatalf("unauthorized actor: %v", err)
	}
}
