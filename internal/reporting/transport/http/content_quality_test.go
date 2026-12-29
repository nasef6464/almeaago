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

type qualityHTTPRepo struct {
	stubReportRepo
	calls int
}

func (r *qualityHTTPRepo) ContentQuality(_ context.Context, q reporting.ContentQualityQuery) (reporting.ContentQualityPage, error) {
	r.calls++
	return reporting.ContentQualityPage{PathID: q.PathID, SubjectID: q.SubjectID, Items: []reporting.ContentQualitySkill{}, Page: q.Page, Limit: q.Limit, PublishedQuestions: 4}, nil
}
func TestContentQualityHTTPPrivateScope(t *testing.T) {
	repo := &qualityHTTPRepo{}
	auth := &stubAuthenticator{}
	handler := New(reportingapp.NewService(repo), auth)
	base := "/content-quality?pathId=10000000-0000-4000-8000-000000000001&subjectId=10000000-0000-4000-8000-000000000002"
	for _, role := range []identity.Role{identity.RoleStudent, identity.RoleTeacher, identity.RoleSupervisor, identity.RoleSchoolAdmin, identity.RoleParent, identity.RoleAdmin} {
		auth.authenticated = identityapp.Authenticated{User: identity.User{ID: "actor", Roles: []identity.Role{role}}}
		rr := httptest.NewRecorder()
		handler.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, base, nil))
		want := 403
		if role == identity.RoleAdmin {
			want = 200
		}
		if rr.Code != want || rr.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("role %s: %d %s", role, rr.Code, rr.Body.String())
		}
	}
	rr := httptest.NewRecorder()
	handler.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, base+"&limit=101", nil))
	if rr.Code != 400 || repo.calls != 1 {
		t.Fatalf("invalid %d calls=%d", rr.Code, repo.calls)
	}
}
