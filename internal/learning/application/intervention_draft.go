package application

import (
	"context"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func (s *InterventionService) SaveDraft(ctx context.Context, actor identity.User, input learning.InterventionCreate) (learning.SchoolIntervention, error) {
	if err := validateInterventionDraftInput(actor, input); err != nil {
		return learning.SchoolIntervention{}, err
	}
	input, _, err := s.prepare(ctx, actor, input)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	return s.repo.SaveSchoolInterventionDraft(ctx, actor.ID, input)
}

func (s *InterventionService) ActivateDraft(ctx context.Context, actor identity.User, id string, expected time.Time) (learning.SchoolIntervention, error) {
	if !learningScopeUUID.MatchString(id) || expected.IsZero() {
		return learning.SchoolIntervention{}, ErrInvalidInput
	}
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleSchoolAdmin) && !actor.HasRole(identity.RoleSupervisor) {
		return learning.SchoolIntervention{}, ErrForbidden
	}
	draft, err := s.repo.GetSchoolIntervention(ctx, id)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	if err = s.authorize(ctx, actor, draft.SchoolID, draft.ClassID, true); err != nil {
		return learning.SchoolIntervention{}, err
	}
	if draft.Status != learning.InterventionDraft || !draft.UpdatedAt.Equal(expected) {
		return learning.SchoolIntervention{}, ErrConflict
	}
	input := learning.InterventionCreate{
		SchoolID: draft.SchoolID, ClassID: draft.ClassID, StudentID: draft.StudentID, PathID: draft.PathID,
		SubjectID: draft.SubjectID, SkillID: draft.SkillID, FollowUpAt: draft.FollowUpAt,
		RemediationThreshold: draft.RemediationThreshold, MinimumEvidence: draft.MinimumEvidence,
	}
	input, plan, err := s.prepare(ctx, actor, input)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	items, err := s.studyPlan.generateItems(ctx, input.StudentID, plan)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	baseline, err := s.repo.InterventionEvidenceSnapshot(ctx, input.StudentID, input.PathID, input.SubjectID, input.SkillID, nil)
	if err != nil {
		return learning.SchoolIntervention{}, err
	}
	return s.repo.ActivateSchoolInterventionDraft(ctx, actor.ID, id, expected, plan, items, baseline)
}
