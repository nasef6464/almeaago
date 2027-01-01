package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// ParentClassroomSessions is the parent feedback view of ended classroom
// sessions: a parent sees only a linked child's own attendance and answer
// totals. An unlinked child is forbidden, not an empty list.
func (s *Service) ParentClassroomSessions(ctx context.Context, actor identity.User, studentID string) ([]realtime.ParentClassroomSession, error) {
	studentID = strings.ToLower(strings.TrimSpace(studentID))
	if !actor.HasRole(identity.RoleParent) || !sessionSchoolUUIDPattern.MatchString(studentID) {
		return nil, ErrForbidden
	}
	rows, linked, err := s.repo.ParentClassroomSessions(ctx, actor.ID, studentID)
	if err != nil {
		return nil, err
	}
	if !linked {
		return nil, ErrForbidden
	}
	if rows == nil {
		rows = []realtime.ParentClassroomSession{}
	}
	return rows, nil
}
