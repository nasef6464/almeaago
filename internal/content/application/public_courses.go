package application

import (
	"context"
	"errors"
	"strings"

	content "github.com/nasef6464/almeaago/internal/content/domain"
)

type publicPathCourseReader interface {
	ListPublicCoursesForPath(context.Context, int, string) ([]content.PublicCourse, error)
}

type publicCourseReader interface {
	ListPublicCourses(context.Context, int) ([]content.PublicCourse, error)
}

// PublicCourses deliberately uses a distinct anonymous read model, not the
// staff ListCourses API. The repository enforces publication and taxonomy scope.
func (s *Service) PublicCourses(ctx context.Context, limit int, pathIDs ...string) ([]content.PublicCourse, error) {
	if limit < 1 || limit > 100 {
		return nil, ErrInvalidInput
	}
	if s == nil || s.repo == nil {
		return nil, errors.New("public course reader unavailable")
	}
	if len(pathIDs) > 1 {
		return nil, ErrInvalidInput
	}
	if len(pathIDs) == 1 {
		pathID := strings.TrimSpace(pathIDs[0])
		if pathID != "" {
			if !announcementUUIDPattern.MatchString(pathID) {
				return nil, ErrInvalidInput
			}
			reader, ok := s.repo.(publicPathCourseReader)
			if !ok {
				return nil, errors.New("path course reader unavailable")
			}
			return reader.ListPublicCoursesForPath(ctx, limit, pathID)
		}
	}
	reader, ok := s.repo.(publicCourseReader)
	if !ok {
		return nil, errors.New("public course reader unavailable")
	}
	return reader.ListPublicCourses(ctx, limit)
}
