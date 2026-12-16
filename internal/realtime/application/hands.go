package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) RaisedHands(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (HandRaiseSummary, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return HandRaiseSummary{}, err
	}
	isStudent := actor.HasRole(identity.RoleStudent)
	if isStudent {
		if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
			return HandRaiseSummary{}, err
		}
	} else if err = s.canView(ctx, actor, session); err != nil {
		return HandRaiseSummary{}, err
	}
	rows, err := s.repo.ListRaisedHands(ctx, session.ID)
	if err != nil {
		return HandRaiseSummary{}, err
	}
	if isStudent {
		mine := false
		for _, row := range rows {
			if row.StudentID == actor.ID {
				mine = true
				break
			}
		}
		return HandRaiseSummary{RaisedHands: []realtime.HandRaise{}, MyHandRaised: mine}, nil
	}
	return HandRaiseSummary{RaisedHands: rows}, nil
}

func (s *Service) RaiseHand(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.HandRaise, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.HandRaise{}, err
	}
	if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
		return realtime.HandRaise{}, err
	}
	out, err := s.repo.RaiseHand(ctx, session.ID, actor.ID)
	if err == nil {
		s.emit(ctx, "hand.raised", session.ID, map[string]any{"studentId": actor.ID})
	}
	return out, err
}

func (s *Service) LowerHand(
	ctx context.Context,
	actor identity.User,
	sessionID, studentID string,
) error {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return err
	}
	targetID := strings.TrimSpace(studentID)
	if actor.HasRole(identity.RoleStudent) {
		if targetID != "" && targetID != actor.ID {
			return ErrForbidden
		}
		if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
			return err
		}
		targetID = actor.ID
	} else {
		if err = s.canControl(ctx, actor, session); err != nil {
			return err
		}
		if targetID == "" {
			return ErrInvalidInput
		}
	}
	err = s.repo.LowerHand(ctx, session.ID, targetID, actor.ID)
	if err == nil {
		s.emit(ctx, "hand.lowered", session.ID, map[string]any{"studentId": targetID})
	}
	return err
}
