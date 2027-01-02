package reportinghttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitydomain "github.com/nasef6464/almeaago/internal/identity/domain"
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
	scope      reporting.ResolvedScope
	scopeErr   error
	lastUser   identitydomain.User
	lastQuery  reporting.Query
	overview   reporting.Overview
	results    reporting.ResultPage
	exportRows []reporting.ResultItem
	exportTot  int
}

func (s *stubReportRepo) ResolveScope(_ context.Context, actor identitydomain.User, query reporting.Query) (reporting.ResolvedScope, error) {
	s.lastUser = actor
	s.lastQuery = query
	if s.scopeErr != nil {
		return reporting.ResolvedScope{}, s.scopeErr
	}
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

func TestReportingSupervisorHTTPScopeAllowAndDeny(t *testing.T) {
	const schoolID = "0199aabb-ccdd-7eee-8fff-001122334455"
	const classID = "0199aabb-ccdd-7eee-8fff-001122334466"
	supervisor := identitydomain.User{
		ID:    "0199aabb-ccdd-7eee-8fff-001122334401",
		Roles: []identitydomain.Role{identitydomain.RoleSupervisor},
	}
	auth := &stubAuthenticator{authenticated: identityapp.Authenticated{User: supervisor}}

	allowedRepo := &stubReportRepo{
		scope: reporting.ResolvedScope{
			Kind:              reporting.ScopeSupervisor,
			ActorUserID:       supervisor.ID,
			SchoolID:          schoolID,
			AllowedClassIDs:   []string{classID},
			RestrictToClasses: true,
			CanDetail:         true,
			CanExport:         false,
		},
		overview: reporting.Overview{
			Scope: reporting.ScopeSummary{Kind: reporting.ScopeSupervisor, SchoolID: schoolID, StudentCount: 2, CanDetail: true},
		},
		results: reporting.ResultPage{Page: 1, Limit: 20, Total: 0, Items: []reporting.ResultItem{}},
	}
	handler := New(reportingapp.NewService(allowedRepo), auth)

	req := httptest.NewRequest(http.MethodGet, "/overview?schoolId="+schoolID, nil)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("supervisor overview without classId returned %d: %s", w.Code, w.Body.String())
	}
	if allowedRepo.lastQuery.SchoolID != schoolID || allowedRepo.lastQuery.ClassID != "" {
		t.Fatalf("unexpected resolved query: %+v", allowedRepo.lastQuery)
	}

	req = httptest.NewRequest(http.MethodGet, "/results?schoolId="+schoolID+"&page=1&limit=20", nil)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("supervisor results without classId returned %d: %s", w.Code, w.Body.String())
	}

	forbiddenRepo := &stubReportRepo{scopeErr: reporting.ErrForbidden}
	forbiddenHandler := New(reportingapp.NewService(forbiddenRepo), auth)
	for _, target := range []string{
		"/overview?schoolId=" + schoolID + "&classId=" + classID,
		"/results?schoolId=" + schoolID + "&classId=" + classID + "&page=1&limit=20",
	} {
		req = httptest.NewRequest(http.MethodGet, target, nil)
		w = httptest.NewRecorder()
		forbiddenHandler.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("%s expected 403, got %d: %s", target, w.Code, w.Body.String())
		}
	}
}

func TestXLSXReportHTTPUsesExistingScopeAndNoPartialDownload(t *testing.T) {
	admin := identitydomain.User{ID: "00000000-0000-0000-0000-000000000001", Roles: []identitydomain.Role{identitydomain.RoleAdmin}}
	auth := &stubAuthenticator{authenticated: identityapp.Authenticated{User: admin}}
	repo := &stubReportRepo{scope: reporting.ResolvedScope{Kind: reporting.ScopeSchool, CanDetail: true, CanExport: true}, exportTot: 1, exportRows: []reporting.ResultItem{{StudentName: "=اسم آمن"}}}
	h := New(reportingapp.NewService(repo), auth)
	req := httptest.NewRequest(http.MethodGet, "/results.xlsx?schoolId=0199aabb-ccdd-7eee-8fff-001122334455", nil)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != 200 || w.Header().Get("Content-Type") != "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || w.Header().Get("Cache-Control") != "private, no-store" || w.Header().Get("Content-Disposition") != "attachment; filename=\"school-assessment-results.xlsx\"" || !strings.HasPrefix(w.Body.String(), "PK") {
		t.Fatalf("invalid XLSX HTTP response: %d %v", w.Code, w.Header())
	}
	if repo.lastQuery.SchoolID != "0199aabb-ccdd-7eee-8fff-001122334455" {
		t.Fatal("school scope lost")
	}
	repo.scope.CanExport = false
	w = httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != 403 || strings.HasPrefix(w.Body.String(), "PK") || w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatal("forbidden scope returned export")
	}
	repo.scope.CanExport = true
	repo.exportTot = reportingapp.MaxExportRows + 1
	w = httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != 413 || strings.HasPrefix(w.Body.String(), "PK") {
		t.Fatal("oversize returned partial file")
	}
	repo.exportTot = 1
	repo.exportRows[0].StudentName = "unsupported\x00text"
	w = httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != 422 || strings.HasPrefix(w.Body.String(), "PK") {
		t.Fatal("invalid text returned partial file")
	}
}
