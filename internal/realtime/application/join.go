package application

import (
	"context"
	"regexp"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) JoinByPIN(
	ctx context.Context,
	actor identity.User,
	pin, method string,
) (realtime.Participant, realtime.Session, error) {
	pin = strings.TrimSpace(pin)
	method = strings.TrimSpace(method)
	if method == "" {
		method = "pin"
	}
	if !actor.HasRole(identity.RoleStudent) ||
		!regexp.MustCompile("^[0-9]{6}$").MatchString(pin) ||
		!validJoinMethod(method) {
		return realtime.Participant{}, realtime.Session{}, ErrForbidden
	}
	if len(s.pinSecret) == 0 || s.org == nil {
		return realtime.Participant{}, realtime.Session{}, ErrUnavailable
	}
	session, err := s.repo.FindLiveByPINHash(ctx, s.hashPIN(pin))
	if err != nil {
		return realtime.Participant{}, realtime.Session{}, err
	}
	participant, err := s.joinSession(ctx, actor, session, method)
	return participant, session, err
}

func (s *Service) Join(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.Participant, realtime.Session, error) {
	if !actor.HasRole(identity.RoleStudent) {
		return realtime.Participant{}, realtime.Session{}, ErrForbidden
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Participant{}, realtime.Session{}, err
	}
	if session.Status == realtime.SessionEnded || session.Status == realtime.SessionArchived {
		// Reopening an old link confirms prior participation only. Never join,
		// emit presence, or expose questions for someone who did not attend.
		existing, err := s.repo.Participant(ctx, session.ID, actor.ID)
		if err != nil || existing.JoinedAt == nil {
			return realtime.Participant{}, realtime.Session{}, ErrNotFound
		}
		return existing, session, nil
	}
	if session.Status != realtime.SessionLive {
		return realtime.Participant{}, realtime.Session{}, ErrNotFound
	}
	participant, err := s.joinSession(ctx, actor, session, "dashboard_cta")
	return participant, session, err
}

func (s *Service) joinSession(
	ctx context.Context,
	actor identity.User,
	session realtime.Session,
	method string,
) (realtime.Participant, error) {
	enabled, err := s.moduleEnabled(ctx, session.SchoolID)
	if err != nil {
		return realtime.Participant{}, err
	}
	if !enabled {
		return realtime.Participant{}, ErrForbidden
	}
	ok, err := s.org.CanStudentJoinSmartClassroom(ctx, actor.ID, session.SchoolID, session.ClassID)
	if err != nil {
		return realtime.Participant{}, err
	}
	if !ok {
		return realtime.Participant{}, ErrForbidden
	}
	participant, err := s.repo.JoinSession(ctx, session.ID, actor.ID, method)
	if err == nil {
		s.emit(ctx, "participant.joined", session.ID, map[string]any{
			"studentId": actor.ID,
			"method":    method,
			"status":    participant.AttendanceStatus,
		})
	}
	return participant, err
}
