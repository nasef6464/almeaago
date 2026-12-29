package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type NominationStore interface {
	SubmitNomination(context.Context, string, rewards.NominationInput) (rewards.Nomination, error)
	ListNominations(context.Context, string, bool, string, string) ([]rewards.Nomination, error)
	FinishNomination(context.Context, string, string, bool) error
}

func (s *Service) SubmitNomination(ctx context.Context, actor identity.User, in rewards.NominationInput) (rewards.Nomination, error) {
	if !actor.HasRole(identity.RoleTeacher) {
		return rewards.Nomination{}, rewards.ErrNominationForbidden
	}
	in.Reason = strings.TrimSpace(in.Reason)
	if !validAppeal(actor.ID, in.RequestID, in.Reason) || !rewardUUID.MatchString(in.SchoolID) || !rewardUUID.MatchString(in.ClassID) || !rewardUUID.MatchString(in.SubjectID) || !rewardUUID.MatchString(in.StudentID) || actor.ID == in.StudentID {
		return rewards.Nomination{}, rewards.ErrInvalidInput
	}
	in.SchoolID = strings.ToLower(in.SchoolID)
	in.ClassID = strings.ToLower(in.ClassID)
	in.SubjectID = strings.ToLower(in.SubjectID)
	in.StudentID = strings.ToLower(in.StudentID)
	in.RequestID = strings.ToLower(in.RequestID)
	return s.repo.SubmitNomination(ctx, actor.ID, in)
}

func (s *Service) ListNominations(ctx context.Context, actor identity.User, supervisor bool, schoolID, before string) ([]rewards.Nomination, error) {
	if supervisor && !actor.HasRole(identity.RoleSupervisor) || !supervisor && !actor.HasRole(identity.RoleTeacher) {
		return nil, rewards.ErrNominationForbidden
	}
	if !rewardUUID.MatchString(schoolID) || before != "" && !rewardUUID.MatchString(before) {
		return nil, rewards.ErrInvalidInput
	}
	return s.repo.ListNominations(ctx, actor.ID, supervisor, schoolID, before)
}

func (s *Service) FinishNomination(ctx context.Context, actor identity.User, id string, supervisor bool) error {
	if supervisor && !actor.HasRole(identity.RoleSupervisor) || !supervisor && !actor.HasRole(identity.RoleTeacher) {
		return rewards.ErrNominationForbidden
	}
	if !rewardUUID.MatchString(id) {
		return rewards.ErrInvalidInput
	}
	return s.repo.FinishNomination(ctx, actor.ID, id, supervisor)
}
