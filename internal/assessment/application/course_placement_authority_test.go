package application

import (
	"context"
	"errors"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func TestCoursePlacementWithoutContentAuthorityIsForbidden(t *testing.T) {
	s := NewPlacementService(&placementRepoStub{}, NewService(&definitionRepoStub{a: placementDefinition("teacher-1")}), placementContentStub{ok: true})
	_, err := s.Create(context.Background(), placementTeacher("teacher-1"), "00000000-0000-4000-8000-000000000001", assessment.PlacementWrite{Slot: assessment.PlacementCourse, ExpectedPublishedVersion: 1, PathID: "path-1", SubjectID: "subject-1", CourseID: "course-other", IsVisible: true})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("unrelated or unverified course authority must fail: %v", err)
	}
}

type courseAuthorityStub struct {
	allowed  bool
	revision int
}

func (s courseAuthorityStub) AuthorizeCoursePlacement(context.Context, identity.User, string, string, string, bool) (int, bool, error) {
	return s.revision, s.allowed, nil
}
