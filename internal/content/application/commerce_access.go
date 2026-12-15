package application

import (
	"context"
	"strings"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type CourseAccessResolver interface {
	CheckCourseAccess(ctx context.Context, userID, courseID string) (allowed bool, configured bool, reason string, err error)
}

// Public course reads use the same active, visible commerce product as the
// guide. A guest never receives account or school entitlements.
type publicCourseAccessResolver interface {
	CheckPublicCourseAccess(context.Context, string) (bool, bool, string, error)
}

func (s *Service) resolveCourseReadAccess(ctx context.Context, actor identity.User, courseID string) (bool, bool, string, error) {
	if s.courseAccess == nil {
		return false, false, "commerce_unavailable", nil
	}
	if strings.TrimSpace(actor.ID) != "" {
		return s.courseAccess.CheckCourseAccess(ctx, actor.ID, courseID)
	}
	public, ok := s.courseAccess.(publicCourseAccessResolver)
	if !ok {
		return false, false, "commerce_unavailable", nil
	}
	allowed, configured, reason, err := public.CheckPublicCourseAccess(ctx, courseID)
	return allowed && configured && reason == "free_product", configured, reason, err
}

func (s *Service) applyCourseAccess(ctx context.Context, actor identity.User, row *content.LearnerCourse) error {
	if s.courseAccess == nil {
		row.AccessAllowed = false
		row.AccessConfigured = false
		row.AccessReason = "commerce_unavailable"
		for mi := range row.Modules {
			for li := range row.Modules[mi].Lessons {
				if !row.Modules[mi].Lessons[li].IsPreview {
					row.Modules[mi].Lessons[li].CommerceLocked = true
				}
			}
		}
		return nil
	}
	allowed, configured, reason, err := s.resolveCourseReadAccess(ctx, actor, row.Course.ID)
	if err != nil {
		return err
	}
	row.AccessAllowed = allowed
	row.AccessConfigured = configured
	row.AccessReason = reason
	for mi := range row.Modules {
		for li := range row.Modules[mi].Lessons {
			lesson := &row.Modules[mi].Lessons[li]
			if allowed {
				// Entitlement opens subscription-locked lessons too; the
				// learner projection must not keep showing them locked.
				lesson.IsLocked = false
				lesson.CommerceLocked = false
			} else if !lesson.IsPreview {
				lesson.CommerceLocked = true
			}
		}
	}
	return nil
}

func (s *Service) checkCourseLessonAccess(ctx context.Context, actor identity.User, courseID string, row content.LearnerLessonDetail) error {
	if row.IsPreview {
		return nil
	}
	if s.courseAccess == nil {
		return ErrForbidden
	}
	allowed, _, _, err := s.resolveCourseReadAccess(ctx, actor, strings.TrimSpace(courseID))
	if err != nil {
		return err
	}
	if !allowed {
		return ErrForbidden
	}
	return nil
}
