package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) XAPIStatements(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) ([]realtime.XAPIStatement, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return nil, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return nil, err
	}
	allowed, err := s.canViewIndividualReport(ctx, actor, session)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrForbidden
	}
	return s.repo.SynthesizeXAPIStatements(ctx, session.ID)
}
