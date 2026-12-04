package reportinghttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitydomain "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	reportingapp "github.com/nasef6464/almeaago/internal/reporting/application"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func TestParseDateRangeUsesInclusiveDateTo(t *testing.T) {
	fromAt, toAt, err := parseDateRange("2026-09-01", "2026-09-28")
	if err != nil {
		t.Fatal(err)
	}
	if fromAt == nil || fromAt.Format("2006-01-02") != "2026-09-01" {
		t.Fatalf("unexpected from date: %v", fromAt)
	}
	if toAt == nil || toAt.Format("2006-01-02") != "2026-09-29" {
		t.Fatalf("dateTo must become an exclusive next-day boundary: %v", toAt)
	}
}

func TestParseDateRangeRejectsInvalidOrInvertedDates(t *testing.T) {
	if _, _, err := parseDateRange("not-a-date", ""); !errors.Is(err, reportingapp.ErrInvalidInput) {
		t.Fatalf("expected invalid date error, got %v", err)
	}
	if _, _, err := parseDateRange("2026-09-29", "2026-09-28"); !errors.Is(err, reportingapp.ErrInvalidInput) {
		t.Fatalf("expected inverted range error, got %v", err)
	}
}

func TestParseDateRangeNormalizesUTC(t *testing.T) {
	fromAt, toAt, err := parseDateRange("", "2026-09-28")
	if err != nil {
		t.Fatal(err)
	}
	if fromAt != nil {
		t.Fatalf("unexpected from date: %v", fromAt)
	}
	if toAt == nil || toAt.Location() != time.UTC {
		t.Fatalf("expected UTC exclusive bound: %v", toAt)
	}
}

type stubAuthenticator struct {
	authenticated identityapp.Authenticated
	err           error
}

func (s *stubAuthenticator) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return s.authenticated, s.err
}

type stubReportRepo struct {
	scope       reporting.ResolvedScope
	overview    reporting.Overview
	results     reporting.ResultPage
	exportRows  []reporting.ResultItem
	exportTot   int
	measurement reporting.SchoolMeasurementCounts
}

func (s *stubReportRepo) ResolveScope(context.Context, identitydomain.User, reporting.Query) (reporting.ResolvedScope, error) {
	return s.scope, nil
}
func (s *stubReportRepo) Overview(context.Context, reporting.ResolvedScope, reporting.Query) (reporting.Overview, error) {
	return s.overview, nil
}
func (s *stubReportRepo) Results(context.Context, reporting.ResolvedScope, reporting.Query, int, int) (reporting.ResultPage, error) {
	return s.results, nil
}
func (s *stubReportRepo) ExportResults(context.Context, reporting.ResolvedScope, reporting.Query, int) ([]reporting.ResultItem, int, error) {
	return s.exportRows, s.exportTot, nil
}

func (s *stubReportRepo) PublishedGoalSupply(context.Context, string, time.Time, int64, int) ([]reporting.PublishedGoalSupplyItem, error) {
	return []reporting.PublishedGoalSupplyItem{}, nil
}

func (s *stubReportRepo) SchoolMeasurementCounts(context.Context, string, time.Time) (reporting.SchoolMeasurementCounts, error) {
	return s.measurement, nil
}

func TestSchoolMeasurementEndpointDoesNotSerializeSuppressedCells(t *testing.T) {
	repo := &stubReportRepo{measurement: reporting.SchoolMeasurementCounts{Targeted: 10, Measured: 9}}
	svc := reportingapp.NewService(repo).WithSchoolMeasurementMinimum(2)
	auth := &stubAuthenticator{authenticated: identityapp.Authenticated{User: identitydomain.User{
		ID: "admin-1", Roles: []identitydomain.Role{identitydomain.RoleAdmin},
	}}}
	handler := New(svc, auth)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/school-measurement", nil))
	var body map[string]any
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil ||
		response.Code != http.StatusOK || body["status"] != "withheld" || len(body) != 1 ||
		response.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("withheld response included extra data: %d %v %v", response.Code, body, err)
	}
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/school-measurement?schoolId=other", nil))
	if response.Code != http.StatusBadRequest {
		t.Fatalf("arbitrary filters were accepted: %d", response.Code)
	}
}

func TestReportingEndpointsCacheControl(t *testing.T) {
	admin := identitydomain.User{
		ID:    "00000000-0000-0000-0000-000000000001",
		Roles: []identitydomain.Role{identitydomain.RoleAdmin},
	}
	auth := &stubAuthenticator{
		authenticated: identityapp.Authenticated{
			User: admin,
		},
	}
	repo := &stubReportRepo{
		scope: reporting.ResolvedScope{
			Kind:      reporting.ScopePlatform,
			CanDetail: true,
			CanExport: true,
		},
		overview: reporting.Overview{
			Scope: reporting.ScopeSummary{Kind: reporting.ScopePlatform},
		},
		results: reporting.ResultPage{
			Page: 1, Limit: 20, Total: 1, Items: []reporting.ResultItem{},
		},
		exportRows: []reporting.ResultItem{
			{
				AttemptID:         "00000000-0000-0000-0000-000000000002",
				StudentID:         "00000000-0000-0000-0000-000000000003",
				StudentName:       "طالب",
				AssessmentID:      "00000000-0000-0000-0000-000000000004",
				AssessmentVersion: 1,
				Title:             "اختبار",
				Score:             85.0,
				Passed:            true,
				FinalizedAt:       time.Now().UTC(),
			},
		},
		exportTot: 1,
	}
	svc := reportingapp.NewService(repo)
	handler := New(svc, auth)

	// 1. GET /overview
	req := httptest.NewRequest(http.MethodGet, "/overview", nil)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("overview returned code %d: %s", w.Code, w.Body.String())
	}
	if got := w.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Fatalf("overview Cache-Control = %q, want 'private, no-store'", got)
	}

	// 2. GET /results
	req = httptest.NewRequest(http.MethodGet, "/results?page=1&limit=20", nil)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("results returned code %d: %s", w.Code, w.Body.String())
	}
	if got := w.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Fatalf("results Cache-Control = %q, want 'private, no-store'", got)
	}

	// 3. GET /results.csv
	req = httptest.NewRequest(http.MethodGet, "/results.csv", nil)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("exportResults returned code %d: %s", w.Code, w.Body.String())
	}
	if got := w.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Fatalf("exportResults Cache-Control = %q, want 'private, no-store'", got)
	}

	// 4. Unauthenticated request to /overview
	unauthHandler := New(svc, &stubAuthenticator{err: errors.New("unauthorized")})
	req = httptest.NewRequest(http.MethodGet, "/overview", nil)
	w = httptest.NewRecorder()
	unauthHandler.ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated overview returned code %d: %s", w.Code, w.Body.String())
	}
	if got := w.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Fatalf("unauthenticated overview Cache-Control = %q, want 'private, no-store'", got)
	}
}

func TestPublishedGoalSupplyEndpoint(t *testing.T) {
	auth := &stubAuthenticator{authenticated: identityapp.Authenticated{User: identitydomain.User{
		ID: "report-admin", Roles: []identitydomain.Role{identitydomain.RoleAdmin},
	}}}
	handler := New(reportingapp.NewService(&stubReportRepo{}), auth)
	for _, tc := range []struct {
		query string
		code  int
	}{
		{"", http.StatusOK}, {"?page=2", http.StatusOK}, {"?page=", http.StatusBadRequest},
		{"?page=0", http.StatusBadRequest}, {"?page=10001", http.StatusBadRequest},
		{"?page=1&page=2", http.StatusBadRequest}, {"?schoolId=any", http.StatusBadRequest},
		{"?page=%ZZ", http.StatusBadRequest},
	} {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/published-goal-supply"+tc.query, nil))
		if response.Code != tc.code || response.Header().Get("Cache-Control") != "private, no-store" {
			t.Errorf("query %q: got %d, want %d; %s", tc.query, response.Code, tc.code, response.Body)
		}
		if tc.code == http.StatusOK && response.Body.String() != "{\"items\":[],\"hasMore\":false}\n" {
			t.Errorf("unexpected success payload: %s", response.Body)
		}
	}
	auth.authenticated.User.Roles = []identitydomain.Role{identitydomain.RoleStudent}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/published-goal-supply", nil))
	if response.Code != http.StatusForbidden {
		t.Fatalf("student received %d", response.Code)
	}
}

type independentMeasurementFixture struct {
	counts learning.IndependentGoalMeasurementCounts
	calls  int
}

func (r *independentMeasurementFixture) CountIndependentGoalMeasurement(context.Context, string, learning.IndependentGoalMeasurementWindow) (learning.IndependentGoalMeasurementCounts, error) {
	r.calls++
	return r.counts, nil
}

func TestIndependentGoalMeasurementSuppressesComplementaryCounts(t *testing.T) {
	reader := &independentMeasurementFixture{counts: learning.IndependentGoalMeasurementCounts{PathName: "Quantitative", Participants: 4, Measured: 2}}
	service := reportingapp.NewService(&stubReportRepo{})
	actor := &stubAuthenticator{authenticated: identityapp.Authenticated{User: identitydomain.User{
		ID: "admin-fixture", Roles: []identitydomain.Role{identitydomain.RoleAdmin},
	}}}
	handler := New(service, actor)
	check := func(query string, status int) map[string]any {
		t.Helper()
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/independent-goal-measurement"+query, nil))
		var body map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || rec.Code != status || rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("unexpected status or body: %d %v %s", rec.Code, err, rec.Body)
		}
		return body
	}
	if body := check("", 200); body["status"] != "disabled" || len(body) != 1 || reader.calls != 0 {
		t.Fatalf("disabled view should not read cohort: %v", body)
	}
	from := time.Now().UTC().AddDate(0, 0, -30)
	service.WithIndependentGoalMeasurement(reader, learning.IndependentGoalMeasurementWindow{
		GoalID: "77000000-0000-4000-8000-000000000090", Version: "v1", From: from, Until: from.AddDate(0, 0, 28),
	}, 2)
	check("?goalId=other", 400)
	if body := check("", 200); body["status"] != "available" || body["window"] == nil || body["counts"] == nil || reader.calls != 1 {
		t.Fatalf("bounded view should include released counts and scope: %v", body)
	}
	reader.counts.Measured = 3
	if body := check("", 200); body["status"] != "withheld" || len(body) != 1 {
		t.Fatalf("small cell must conceal all counts and scope: %v", body)
	}
	actor.authenticated.User.Roles = []identitydomain.Role{identitydomain.RoleStudent}
	check("", 403)
	if reader.calls != 2 {
		t.Fatalf("forbidden view should not read cohort: %d", reader.calls)
	}
}
