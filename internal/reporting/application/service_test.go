package application

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

type reportRepoStub struct {
	scope                  reporting.ResolvedScope
	overview               reporting.Overview
	results                reporting.ResultPage
	exportRows             []reporting.ResultItem
	exportTotal            int
	resolveCalls           int
	lastQuery              reporting.Query
	schoolMeasurement      reporting.SchoolMeasurementCounts
	schoolMeasurementCalls int
}

func (s *reportRepoStub) ResolveScope(_ context.Context, _ identity.User, query reporting.Query) (reporting.ResolvedScope, error) {
	s.resolveCalls++
	s.lastQuery = query
	return s.scope, nil
}
func (s *reportRepoStub) Overview(context.Context, reporting.ResolvedScope, reporting.Query) (reporting.Overview, error) {
	return s.overview, nil
}
func (s *reportRepoStub) Results(context.Context, reporting.ResolvedScope, reporting.Query, int, int) (reporting.ResultPage, error) {
	return s.results, nil
}
func (s *reportRepoStub) ExportResults(context.Context, reporting.ResolvedScope, reporting.Query, int) ([]reporting.ResultItem, int, error) {
	return s.exportRows, s.exportTotal, nil
}

func (s *reportRepoStub) PublishedGoalSupply(context.Context, string, time.Time, int64, int) ([]reporting.PublishedGoalSupplyItem, error) {
	return []reporting.PublishedGoalSupplyItem{}, nil
}

func (s *reportRepoStub) SchoolMeasurementCounts(context.Context, string, time.Time) (reporting.SchoolMeasurementCounts, error) {
	s.schoolMeasurementCalls++
	return s.schoolMeasurement, nil
}

func reportActor(role identity.Role) identity.User {
	return identity.User{ID: "actor-1", Roles: []identity.Role{role}}
}

func TestSchoolMeasurementWithholdsComplementarySmallCells(t *testing.T) {
	repo := &reportRepoStub{schoolMeasurement: reporting.SchoolMeasurementCounts{Targeted: 10, Measured: 9}}
	service := NewService(repo).WithSchoolMeasurementMinimum(2)
	out, err := service.SchoolMeasurement(context.Background(), reportActor(identity.RoleAdmin))
	if err != nil || out.Status != "withheld" || out.Counts != nil {
		t.Fatalf("complementary small cell was revealed: %+v, %v", out, err)
	}
	repo.schoolMeasurement.Measured = 6
	out, err = service.SchoolMeasurement(context.Background(), reportActor(identity.RoleAdmin))
	if err != nil || out.Status != "available" || out.Counts == nil || out.Counts.NotMeasured != 4 {
		t.Fatalf("unexpected published counts: %+v, %v", out, err)
	}
}

func TestSchoolMeasurementRequiresAdminAndConfiguredPrivacyPolicy(t *testing.T) {
	repo := &reportRepoStub{}
	service := NewService(repo)
	out, err := service.SchoolMeasurement(context.Background(), reportActor(identity.RoleAdmin))
	if err != nil || out.Status != "disabled" || out.Counts != nil {
		t.Fatalf("report must be disabled without an explicit privacy policy: %+v, %v", out, err)
	}
	service.WithSchoolMeasurementMinimum(2)
	if _, err := service.SchoolMeasurement(context.Background(), reportActor(identity.RoleSchoolAdmin)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("school administrator reached platform counts: %v", err)
	}
	if repo.schoolMeasurementCalls != 0 {
		t.Fatal("restricted requests invoked the school measurement query")
	}
}

func TestOverviewRejectsParentBeforeRepository(t *testing.T) {
	repo := &reportRepoStub{}
	s := NewService(repo)
	_, err := s.Overview(context.Background(), reportActor(identity.RoleParent), reporting.Query{})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
	if repo.resolveCalls != 0 {
		t.Fatalf("repository must not resolve unsupported actor")
	}
}

func TestOverviewAcceptsUUIDv7ScopeIDs(t *testing.T) {
	repo := &reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopeSchool}}
	s := NewService(repo)
	_, err := s.Overview(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{
		SchoolID: "0199aabb-ccdd-7eee-8fff-001122334455",
		ClassID:  "0199aabb-ccdd-7eee-8fff-001122334466",
	})
	if err != nil {
		t.Fatalf("uuidv7 scope should be valid: %v", err)
	}
	if repo.resolveCalls != 1 {
		t.Fatalf("expected one scope resolution, got %d", repo.resolveCalls)
	}
}

func TestResultsFailClosedWhenScopeHasNoDetailPermission(t *testing.T) {
	repo := &reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopeSchool, CanDetail: false}}
	s := NewService(repo)
	_, err := s.Results(context.Background(), reportActor(identity.RoleSchoolAdmin), reporting.Query{}, 1, 20)
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected detail permission denial, got %v", err)
	}
}

func TestExportRejectsOversizedDirectDownload(t *testing.T) {
	repo := &reportRepoStub{
		scope:       reporting.ResolvedScope{Kind: reporting.ScopePlatform, CanExport: true},
		exportTotal: MaxExportRows + 1,
	}
	s := NewService(repo)
	var out bytes.Buffer
	_, err := s.ExportCSV(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{}, &out)
	if !errors.Is(err, ErrTooLarge) {
		t.Fatalf("expected direct export cap, got %v", err)
	}
	if out.Len() != 0 {
		t.Fatalf("oversized export must not emit partial csv")
	}
}

func TestExportCSVContainsOnlySummaryColumns(t *testing.T) {
	repo := &reportRepoStub{
		scope: reporting.ResolvedScope{Kind: reporting.ScopeStudent, CanExport: true},
		exportRows: []reporting.ResultItem{{
			AttemptID: "attempt-1", StudentID: "student-1", StudentName: "سارة",
			AssessmentID: "assessment-1", AssessmentVersion: 2, Title: "اختبار",
			PathID: "path-1", SubjectID: "subject-1", Score: 82, Passed: true,
			CorrectAnswers: 8, WrongAnswers: 2, Unanswered: 0, TimeSpentSeconds: 300,
		}},
		exportTotal: 1,
	}
	s := NewService(repo)
	var out bytes.Buffer
	total, err := s.ExportCSV(context.Background(), reportActor(identity.RoleStudent), reporting.Query{}, &out)
	if err != nil {
		t.Fatal(err)
	}
	if total != 1 {
		t.Fatalf("unexpected total %d", total)
	}
	text := out.String()
	for _, expected := range []string{"attempt_id", "student_name", "score", "correct", "wrong", "unanswered"} {
		if !strings.Contains(text, expected) {
			t.Fatalf("missing summary column %q", expected)
		}
	}
	for _, forbidden := range []string{"selected_option", "correct_option", "answer_key", "question_text"} {
		if strings.Contains(text, forbidden) {
			t.Fatalf("export leaked answer-level field %q", forbidden)
		}
	}
}

func TestOverviewRejectsInvertedDateRangeBeforeRepository(t *testing.T) {
	repo := &reportRepoStub{}
	s := NewService(repo)
	from := time.Date(2026, 9, 28, 0, 0, 0, 0, time.UTC)
	to := from.Add(-24 * time.Hour)
	_, err := s.Overview(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{FromAt: &from, ToAt: &to})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid date range, got %v", err)
	}
	if repo.resolveCalls != 0 {
		t.Fatal("invalid date range must fail before scope resolution")
	}
}

func TestOverviewNormalizesDateRangeToUTC(t *testing.T) {
	repo := &reportRepoStub{scope: reporting.ResolvedScope{Kind: reporting.ScopePlatform}}
	s := NewService(repo)
	loc := time.FixedZone("riyadh", 3*60*60)
	from := time.Date(2026, 9, 1, 0, 0, 0, 0, loc)
	to := time.Date(2026, 10, 1, 0, 0, 0, 0, loc)
	_, err := s.Overview(context.Background(), reportActor(identity.RoleAdmin), reporting.Query{FromAt: &from, ToAt: &to})
	if err != nil {
		t.Fatal(err)
	}
	if repo.lastQuery.FromAt == nil || repo.lastQuery.FromAt.Location() != time.UTC {
		t.Fatalf("expected UTC-normalized from date: %+v", repo.lastQuery.FromAt)
	}
	if repo.lastQuery.ToAt == nil || repo.lastQuery.ToAt.Location() != time.UTC {
		t.Fatalf("expected UTC-normalized to date: %+v", repo.lastQuery.ToAt)
	}
}
