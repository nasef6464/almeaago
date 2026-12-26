package application

import (
	"context"
	"errors"
	"strings"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// AuthorizeCoursePlacement uses the same owner/assignment and author-scope
// boundary as the course editor. The revision is an opaque, server-owned
// authorization token that Assessment must recheck under its course row lock.
// Cleanup may remove or hide an old invalid-scope placement, but never create
// or expose one; the current course's ownership/scope still applies.
func (s *Service) AuthorizeCoursePlacement(ctx context.Context, actor identity.User, courseID, pathID, subjectID string, cleanup bool) (int, bool, error) {
	row, err := s.StaffCourse(ctx, actor, courseID)
	if errors.Is(err, ErrForbidden) || errors.Is(err, content.ErrNotFound) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, err
	}
	if !strings.EqualFold(row.ID, strings.TrimSpace(courseID)) || row.Revision < 1 {
		return 0, false, nil
	}
	if !cleanup && (!strings.EqualFold(row.PathID, strings.TrimSpace(pathID)) || !strings.EqualFold(row.SubjectID, strings.TrimSpace(subjectID))) {
		return 0, false, nil
	}
	return row.Revision, true, nil
}
