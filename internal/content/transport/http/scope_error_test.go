package contenthttp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
)

func TestScopeLockedExplainsConflictInArabic(t *testing.T) {
	r := httptest.NewRecorder()
	writeError(r, content.ErrScopeLocked)
	if r.Code != http.StatusConflict || !strings.Contains(r.Body.String(), "لا يمكن تغيير المسار أو المادة") {
		t.Fatalf("unexpected scope conflict response: %d %s", r.Code, r.Body.String())
	}
}
