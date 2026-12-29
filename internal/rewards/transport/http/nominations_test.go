package rewardshttp

import (
	"errors"
	"net/http/httptest"
	"strings"
	"testing"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
)

type nominationCSRF struct{ stubAuth }

func (nominationCSRF) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "expected" {
		return errors.New("missing csrf")
	}
	return nil
}
func TestNominationHTTPRoleAndCSRF(t *testing.T) {
	for _, tc := range []struct {
		role                     identity.Role
		method, path, csrf, body string
		status                   int
	}{
		{identity.RoleStudent, "GET", "/teacher/nominations?schoolId=aaaaaaaa-0000-4000-8000-000000000001", "", "", 403},
		{identity.RoleTeacher, "POST", "/teacher/nominations", "", "{}", 403},
		{identity.RoleTeacher, "POST", "/teacher/nominations", "expected", "{\"extra\":1}", 400},
		{identity.RoleTeacher, "POST", "/supervisor/nominations/aaaaaaaa-0000-4000-8000-000000000001/review", "expected", "", 403},
		{identity.RoleSupervisor, "POST", "/supervisor/nominations/aaaaaaaa-0000-4000-8000-000000000001/review", "expected", "", 204},
	} {
		h := New(rewardsapp.NewService(&stubRepo{}), nominationCSRF{stubAuth{user: identity.User{ID: "aaaaaaaa-0000-4000-8000-000000000002", Roles: []identity.Role{tc.role}}}})
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		req.Header.Set("Authorization", "Bearer test")
		req.Header.Set("X-CSRF-Token", tc.csrf)
		rr := httptest.NewRecorder()
		h.ServeHTTP(rr, req)
		if rr.Code != tc.status || rr.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("%s %s: %d %s, expected %d", tc.role, tc.path, rr.Code, rr.Body, tc.status)
		}
	}
}
