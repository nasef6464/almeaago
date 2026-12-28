package application

import (
	"context"
	"errors"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (s *Service) AppendVersion(ctx context.Context, actor identity.User, questionID string, expected int, input VersionInput) (question.Question, error) {
	questionID = strings.TrimSpace(questionID)
	if !validUUID(questionID) || expected < 1 {
		return question.Question{}, ErrInvalidInput
	}
	current, err := s.repo.Get(ctx, questionID)
	if err != nil {
		return question.Question{}, err
	}
	isManager, err := s.requireRowAccess(ctx, actor, current)
	if err != nil {
		return question.Question{}, err
	}
	if !isManager && !canEdit(actor, current) {
		return question.Question{}, ErrForbidden
	}
	if current.WorkflowStatus == question.WorkflowArchived {
		return question.Question{}, ErrWorkflow
	}
	// Revising an already approved question is a platform-admin operation:
	// school managers keep their existing draft/review powers, but cannot
	// unilaterally replace approved content and re-approve it.
	canReviseApproved := actor.HasRole(identity.RoleAdmin)
	if current.WorkflowStatus == question.WorkflowApproved && !canReviseApproved {
		return question.Question{}, ErrForbidden
	}
	version, err := normalizeVersion(input)
	if err != nil {
		return question.Question{}, err
	}
	if current.CurrentVersion != expected {
		return question.Question{}, ErrVersionConflict
	}
	if err := validateFigureRevision(current.Version, version); err != nil {
		return question.Question{}, err
	}
	if err := validateVersionAssetUUIDs(version); err != nil {
		return question.Question{}, err
	}
	if !isManager {
		if err := s.requireAuthorScope(ctx, actor, version.PathID, version.SubjectID); err != nil {
			return question.Question{}, err
		}
	}
	row, err := s.repo.AppendVersion(ctx, actor.ID, questionID, expected, canReviseApproved, version)
	if errors.Is(err, question.ErrVersionConflict) {
		return question.Question{}, ErrVersionConflict
	}
	if errors.Is(err, question.ErrWorkflowTransition) {
		return question.Question{}, ErrWorkflow
	}
	return row, err
}

// Preserve historical combined scans when merely revising their metadata. A
// replacement figure is new authored content, not a new combined scan; the
// author must explicitly separate it and supply visible text and choices.
func validateFigureRevision(current question.QuestionVersion, next question.VersionCommand) error {
	if next.OptionsEmbeddedInImage {
		if !current.OptionsEmbeddedInImage || current.ImageAssetID != next.ImageAssetID {
			return ErrSeparateFigureRequired
		}
		return nil
	}
	if !current.OptionsEmbeddedInImage {
		return nil
	}
	if strings.TrimSpace(next.TextContent) == "" {
		return ErrSeparateFigureRequired
	}
	presentation, err := question.ParseLearnerPresentation(next.SourceMeta)
	if err != nil || (presentation != nil && presentation.ShowOptionText != nil && !*presentation.ShowOptionText) {
		return ErrSeparateFigureRequired
	}
	for _, option := range next.Options {
		if strings.TrimSpace(option.Text) == "" && option.AssetID == "" {
			return ErrSeparateFigureRequired
		}
	}
	return nil
}
