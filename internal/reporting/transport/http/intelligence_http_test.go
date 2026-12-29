package reportinghttp

import (
	"context"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reportingapp "github.com/nasef6464/almeaago/internal/reporting/application"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"net/http"
	"net/http/httptest"
	"testing"
)

type intelligenceHTTPRepo struct {
	stubReportRepo
	calls int
}

func (r *intelligenceHTTPRepo) IntelligenceOverview(context.Context, reporting.IntelligenceQuery) (reporting.IntelligenceOverview, error) {
	r.calls++
	return reporting.IntelligenceOverview{TargetPopulationKnown: false}, nil
}
func (r *intelligenceHTTPRepo) IntelligenceSkills(context.Context, reporting.IntelligenceSkillsQuery) (reporting.IntelligenceSkillsPage, error) {
	r.calls++
	return reporting.IntelligenceSkillsPage{}, nil
}
func (r *intelligenceHTTPRepo) IntelligenceGoals(context.Context, reporting.IntelligenceGoalsQuery) (reporting.IntelligenceGoalsPage, error) {
	r.calls++
	return reporting.IntelligenceGoalsPage{}, nil
}
func (r *intelligenceHTTPRepo) IntelligenceSchools(context.Context, reporting.IntelligenceSchoolsQuery) (reporting.IntelligenceSchoolsPage, error) {
	r.calls++
	return reporting.IntelligenceSchoolsPage{}, nil
}
func TestIntelligenceHTTPRoutesAdminOnlyPrivate(t *testing.T) {
	repo := &intelligenceHTTPRepo{}
	auth := &stubAuthenticator{}
	handler := New(reportingapp.NewService(repo, reportingapp.WithGoalCoverageShadowEnabled(true)), auth)
	base := "?pathId=10000000-0000-4000-8000-000000000001&subjectId=10000000-0000-4000-8000-000000000002"
	routes := []string{"/intelligence/overview" + base, "/intelligence/skills" + base + "&source=platform_direct_exam", "/intelligence/goals" + base, "/intelligence/schools" + base}
	for _, role := range []identity.Role{identity.RoleStudent, identity.RoleTeacher, identity.RoleSupervisor, identity.RoleSchoolAdmin, identity.RoleParent, identity.RoleAdmin} {
		auth.authenticated = identityapp.Authenticated{User: identity.User{ID: "actor", Roles: []identity.Role{role}}}
		for _, url := range routes {
			rr := httptest.NewRecorder()
			handler.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, url, nil))
			want := 403
			if role == identity.RoleAdmin {
				want = 200
			}
			if rr.Code != want || rr.Header().Get("Cache-Control") != "private, no-store" {
				t.Fatalf("%s %s: %d %s", role, url, rr.Code, rr.Body.String())
			}
		}
	}
	if repo.calls != 4 {
		t.Fatalf("denied requests leaked into repository: %d", repo.calls)
	}
}
