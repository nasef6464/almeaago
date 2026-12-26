package application

import (
	"context"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// CoursePlacementAuthority belongs to Content. Assessment never guesses
// whether an actor can manage a course from assessment ownership alone.
type CoursePlacementAuthority interface {
	AuthorizeCoursePlacement(context.Context, identity.User, string, string, string, bool) (int, bool, error)
}

func (s *PlacementService) WithCoursePlacementAuthority(authority CoursePlacementAuthority) *PlacementService {
	s.courseAuthority = authority
	return s
}

func (s *PlacementService) authorizeCoursePlacement(ctx context.Context, actor identity.User, def assessment.Assessment, target assessment.PlacementWrite, cleanup bool) (*assessment.CoursePlacementGuard, error) {
	if target.Slot != assessment.PlacementCourse {
		return nil, nil
	}
	if s.courseAuthority == nil {
		return nil, ErrForbidden
	}
	// School assessment placements require a tenant-aware learner delivery
	// contract, not a Commerce override. That contract is not available today.
	// An authorized actor may hide or delete a previously invalid placement.
	if !cleanup && def.OwnerType == assessment.OwnerSchool {
		return nil, ErrForbidden
	}
	revision, allowed, err := s.courseAuthority.AuthorizeCoursePlacement(ctx, actor, target.CourseID, target.PathID, target.SubjectID, cleanup)
	if err != nil {
		return nil, err
	}
	if !allowed || revision < 1 || def.Revision < 1 || def.ID == "" {
		return nil, ErrForbidden
	}
	return &assessment.CoursePlacementGuard{CourseID: target.CourseID, AssessmentID: def.ID, CourseRevision: revision, AssessmentRevision: def.Revision}, nil
}

func placementTarget(p assessment.Placement) assessment.PlacementWrite {
	return assessment.PlacementWrite{Slot: p.Slot, PathID: p.PathID, SubjectID: p.SubjectID, CourseID: p.CourseID, LessonID: p.LessonID, TopicID: p.TopicID}
}
