package application

import (
	"context"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

const studentLiveDiscoveryLimit = 10

func (s *Service) StudentLiveSessions(ctx context.Context, actor identity.User) ([]realtime.StudentLiveSession, error) {
	if !actor.HasRole(identity.RoleStudent) {
		return nil, ErrForbidden
	}
	return s.repo.ListStudentLiveSessions(ctx, actor.ID, studentLiveDiscoveryLimit)
}
