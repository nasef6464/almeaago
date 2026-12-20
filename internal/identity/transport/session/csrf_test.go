package session

import (
	"net/http/httptest"
	"testing"
)

func TestCSRFTokenUsesOnlyHeader(t *testing.T) {
	r := httptest.NewRequest("POST", "/?csrfToken=query", nil)
	r.Header.Set("Cookie", "csrfToken=cookie")
	if CSRFToken(r) != "" {
		t.Fatal("accepted non-header token")
	}
	r.Header.Set("x-csrf-token", " exact ")
	if CSRFToken(r) != " exact " {
		t.Fatal("changed the token before verification")
	}
}
