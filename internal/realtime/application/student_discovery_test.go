package application

import (
	"context"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (r *repoStub) ListStudentLiveSessions(context.Context, string, int) ([]realtime.StudentLiveSession, error) {
	return []realtime.StudentLiveSession{}, nil
}
