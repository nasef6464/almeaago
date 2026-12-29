package application

import (
	"context"
	"errors"
	"testing"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type planPreviewAssessmentStub struct {
	studyPlanAssessmentStub
	student, path string
	called        int
}

func (s *planPreviewAssessmentStub) ListStudyPlanPreviewResources(_ context.Context, student, path string, _ []string, _ []string, limit int) ([]assessment.StudyPlanResource, error) {
	s.student = student
	s.path = path
	s.called++
	if limit != studyPlanPreviewLimit {
		return nil, errors.New("unexpected limit")
	}
	return s.items, nil
}
func TestStudyPlanPreviewAssessmentOnly(t *testing.T) {
	w := validPlanWrite()
	w.CourseIDs = nil
	w.DailyMinutes = 20
	w.EndDate = w.StartDate
	fresh := assessment.StudyPlanResource{PlacementID: "p1", AssessmentID: "a1", AssessmentVersion: 3, SubjectID: w.SubjectIDs[0], Title: "Timed", Slot: assessment.PlacementTests, AssessmentKind: assessment.KindNormal, CanStart: true, TimeLimitSeconds: 1200, PlacementUpdatedAt: time.Unix(100, 0)}
	other := fresh
	other.PlacementID = "p2"
	other.AssessmentID = "a2"
	other.TimeLimitSeconds = 600
	untimed := fresh
	untimed.PlacementID = "untimed"
	untimed.TimeLimitSeconds = 0
	spent := fresh
	spent.PlacementID = "spent"
	spent.CanStart = false
	complete := fresh
	complete.PlacementID = "completed"
	complete.AssessmentID = "a3"
	complete.Completed = true
	resolver := &planPreviewAssessmentStub{studyPlanAssessmentStub: studyPlanAssessmentStub{items: []assessment.StudyPlanResource{fresh, other, untimed, spent, complete}}}
	repo := &studyPlanRepoStub{}
	svc := NewStudyPlanService(repo, studyPlanTaxonomyStub{ok: true}, studyPlanContentStub{ok: true}, resolver)
	got, err := svc.Preview(context.Background(), planStudent(), w)
	if err != nil || got.Scope != "assessment_only" || !got.PreviewOnly || len(got.Scheduled) != 1 || got.TotalMinutes != 10 || len(got.Deferred) != 2 || got.OmittedUntimed != 1 || got.OmittedUnavailable != 1 {
		t.Fatalf("%+v %v", got, err)
	}
	if resolver.student != planStudent().ID || resolver.path != w.PathID || resolver.called != 1 || len(repo.lastItems) != 0 {
		t.Fatal("authorization scope or no-write invariant failed")
	}
	if _, err = svc.Preview(context.Background(), identity.User{ID: "teacher", Roles: []identity.Role{identity.RoleTeacher}}, w); !errors.Is(err, ErrForbidden) {
		t.Fatalf("%v", err)
	}
	w.PathID = ""
	if _, err = svc.Preview(context.Background(), planStudent(), w); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("%v", err)
	}
	if resolver.called != 1 {
		t.Fatal("invalid request reached catalog")
	}
}
func TestStudyPlanPreviewFailsClosedWithoutRevisionSource(t *testing.T) {
	svc := NewStudyPlanService(nil, studyPlanTaxonomyStub{ok: true}, studyPlanContentStub{ok: true}, studyPlanAssessmentStub{})
	if _, err := svc.Preview(context.Background(), planStudent(), validPlanWrite()); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected unavailable preview: %v", err)
	}
}
