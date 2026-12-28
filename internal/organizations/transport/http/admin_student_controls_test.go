package organizationshttp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
)

func TestAdminStudentControlsDoNotBroadenDirectorRoutes(t *testing.T) {
	svc := orgapp.NewService(&repoStub{}, &repoStub{})
	const school = "00000000-0000-0000-0000-000000000101"
	const student = "00000000-0000-0000-0000-000000000102"
	admin := New(svc, authStub{auth: adminAuth()})
	director := New(svc, authStub{auth: schoolAdminAuth()})
	old := NewLegacy(svc, authStub{auth: adminAuth()})
	for _, row := range []struct {
		handler            http.Handler
		method, path, body string
		status             int
	}{
		{admin, "GET", "/" + school + "/students", "", 404},
		{director, "GET", "/" + school + "/students", "", 403},
		{director, "PATCH", "/" + school + "/students/" + student + "/active", `{"isActive":false}`, 403},
		{old, "GET", "/director/schools/" + school + "/students", "", 403},
		{admin, "PATCH", "/" + school + "/students/not-a-uuid/active", `{"isActive":false}`, 400},
		{New(svc, authStub{auth: adminAuth(), csrfErr: identityapp.ErrCSRF}), "PATCH", "/" + school + "/students/" + student + "/active", `{"isActive":false}`, 403},
	} {
		request := httptest.NewRequest(row.method, row.path, strings.NewReader(row.body))
		request.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		row.handler.ServeHTTP(response, request)
		if response.Code != row.status {
			t.Errorf("%s %s: got %d want %d: %s", row.method, row.path, response.Code, row.status, response.Body.String())
		}
		if response.Header().Get("Cache-Control") != "private, no-store" {
			t.Errorf("unexpected cache policy: %s", response.Header().Get("Cache-Control"))
		}
	}
}
