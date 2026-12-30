package organizationshttp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
)

func TestSchoolPortfolioAdminOnlyAndBounded(t *testing.T) {
	for _, tc := range []struct {
		name, path string
		auth       authStub
		want       int
		contains   string
	}{
		{"summary", "/admin/portfolio-summary", authStub{auth: adminAuth()}, 200, `"totalSchools":0`},
		{"directory", "/admin/portfolio?page=2&limit=25&search=%25&readiness=ready", authStub{auth: adminAuth()}, 200, `"page":2`},
		{"non-admin-summary", "/admin/portfolio-summary", authStub{auth: schoolAdminAuth()}, 403, ""},
		{"non-admin-directory", "/admin/portfolio", authStub{auth: schoolAdminAuth()}, 403, ""},
		{"unknown-filter", "/admin/portfolio?readiness=invalid", authStub{auth: adminAuth()}, 400, ""},
		{"oversized-page", "/admin/portfolio?page=1000001", authStub{auth: adminAuth()}, 400, ""},
		{"oversized-limit", "/admin/portfolio?limit=26", authStub{auth: adminAuth()}, 400, ""},
		{"malformed-escape", "/admin/portfolio?search=%GG", authStub{auth: adminAuth()}, 400, ""},
		{"repeated-filter", "/admin/portfolio?readiness=ready&readiness=near_ready", authStub{auth: adminAuth()}, 400, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			handler := New(orgapp.NewService(&repoStub{}), tc.auth)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, tc.path, nil))
			if response.Code != tc.want {
				t.Fatalf("status %d want %d: %s", response.Code, tc.want, response.Body.String())
			}
			if response.Header().Get("Cache-Control") != "private, no-store" {
				t.Fatal("portfolio response not private/no-store")
			}
			if tc.contains != "" && !strings.Contains(response.Body.String(), tc.contains) {
				t.Fatalf("unexpected body: %s", response.Body.String())
			}
		})
	}
}
