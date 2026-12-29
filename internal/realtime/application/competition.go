package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) ConfigureCompetition(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	durationSeconds int,
) (realtime.CompetitionState, error) {
	if durationSeconds < 10 || durationSeconds > 600 {
		return realtime.CompetitionState{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.CompetitionState{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.CompetitionState{}, err
	}
	out, err := s.repo.ConfigureCompetition(ctx, session.ID, actor.ID, durationSeconds)
	if err == nil {
		s.emit(ctx, "competition.updated", session.ID, out)
	}
	return out, err
}

func (s *Service) EndCompetition(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.CompetitionState, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.CompetitionState{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.CompetitionState{}, err
	}
	out, err := s.repo.EndCompetition(ctx, session.ID, actor.ID)
	if err == nil {
		s.emit(ctx, "competition.updated", session.ID, out)
	}
	return out, err
}

func (s *Service) Competition(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.Competition, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Competition{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.Competition{}, err
	}
	allowed, err := s.canViewIndividualReport(ctx, actor, session)
	if err != nil {
		return realtime.Competition{}, err
	}
	if !allowed {
		return realtime.Competition{}, ErrForbidden
	}
	return s.repo.Competition(ctx, session.ID)
}

func (s *Service) ChallengeState(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (*realtime.CompetitionState, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return nil, err
	}
	if actor.HasRole(identity.RoleStudent) {
		if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
			return nil, err
		}

	} else if err = s.canView(ctx, actor, session); err != nil {
		return nil, err
	}
	return s.repo.CompetitionState(ctx, session.ID)
}
