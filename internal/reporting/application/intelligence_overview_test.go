package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"testing"
)

type intelligenceRepoStub struct {
	reportRepoStub
	calls int
	query reporting.IntelligenceQuery
}

func (r *intelligenceRepoStub) IntelligenceOverview(_ context.Context, q reporting.IntelligenceQuery) (reporting.IntelligenceOverview, error) {
	r.calls++
	r.query = q
	v := 7
	rate := 70.0
	return reporting.IntelligenceOverview{Sources: []reporting.IntelligenceSourceSummary{{MeasuredStudents: &v, DistinctResponses: &v, CorrectResponses: &v, RawAccuracy: &rate}}}, nil
}
func TestIntelligenceOverviewScopeAndPeriod(t *testing.T) {
	ctx := context.Background()
	repo := &intelligenceRepoStub{}
	svc := NewService(repo)
	q := reporting.IntelligenceQuery{PathID: "10000000-0000-4000-8000-000000000001", SubjectID: "10000000-0000-4000-8000-000000000002"}
	for _, role := range []identity.Role{identity.RoleTeacher, identity.RoleSchoolAdmin, identity.RoleSupervisor, identity.RoleStudent, identity.RoleParent} {
		if _, err := svc.IntelligenceOverview(ctx, reportActor(role), q); !errors.Is(err, ErrForbidden) {
			t.Fatal(role, err)
		}
	}
	q.Days = 31
	if _, err := svc.IntelligenceOverview(ctx, reportActor(identity.RoleAdmin), q); !errors.Is(err, ErrInvalidInput) {
		t.Fatal(err)
	}
	if repo.calls != 0 {
		t.Fatal("invalid query reached repository")
	}
	q.Days = 0
	if got, err := svc.IntelligenceOverview(ctx, reportActor(identity.RoleAdmin), q); err != nil || repo.calls != 1 || repo.query.Days != 30 || repo.query.AsOf.IsZero() || !repo.query.SuppressLearnerMetrics || got.ReleaseStatus != reporting.IntelligenceAwaitingPrivacyPolicy || !got.Sources[0].Suppressed || got.Sources[0].MeasuredStudents != nil || got.Sources[0].RawAccuracy != nil {
		t.Fatal(repo, err)
	}
}

func TestIntelligenceOverviewSyntheticPreviewExplicit(t *testing.T) {
	repo := &intelligenceRepoStub{}
	svc := NewService(repo, WithSyntheticIntelligencePreview(true))
	got, err := svc.IntelligenceOverview(context.Background(), reportActor(identity.RoleAdmin), reporting.IntelligenceQuery{PathID: "10000000-0000-4000-8000-000000000001", SubjectID: "10000000-0000-4000-8000-000000000002"})
	if err != nil || repo.query.SuppressLearnerMetrics || got.ReleaseStatus != reporting.IntelligenceSyntheticPreview || got.Sources[0].MeasuredStudents == nil {
		t.Fatalf("preview %+v %v", got, err)
	}
}
