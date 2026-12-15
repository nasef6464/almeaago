package parentshttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
)

type csrfRejectingAuth struct{}

func (csrfRejectingAuth) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{}, nil
}
func (csrfRejectingAuth) VerifyCSRF(identityapp.Authenticated, string) error {
	return errors.New("invalid csrf")
}

// The destructive unlink/undo writes must reject a bad CSRF token before
// reaching the service (nil service here proves the handler never calls it).
func TestUnlinkAndUndoRequireCSRF(t *testing.T) {
	h := New(nil, csrfRejectingAuth{})
	for _, tc := range []struct{ method, path, body string }{
		{http.MethodDelete, "/linked-students/child-1", `{"confirmName":"سارة"}`},
		{http.MethodPost, "/linked-students/child-1/undo-unlink", ""},
	} {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("%s %s: expected 403 without valid CSRF, got %d", tc.method, tc.path, rec.Code)
		}
	}
}
