package sessiontoken

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// The cookie and header names are a wire contract with the web client;
// pinning the literals here catches an accidental rename that tests using
// the constants on both sides would miss.
func TestWireNamesArePinned(t *testing.T) {
	if CookieName != "almeaa_access_token" {
		t.Fatalf("CookieName=%q, want almeaa_access_token", CookieName)
	}
	if CSRFHeaderName != "X-CSRF-Token" {
		t.Fatalf("CSRFHeaderName=%q, want X-CSRF-Token", CSRFHeaderName)
	}
}

func TestCookieTokenTrimsAndIgnoresBearer(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/", nil)
	req.AddCookie(&http.Cookie{Name: CookieName, Value: " session-token "})
	req.Header.Set("Authorization", "Bearer bearer-token")
	if got := CookieToken(req); got != "session-token" {
		t.Fatalf("CookieToken=%q, want trimmed cookie value", got)
	}

	bearerOnly := httptest.NewRequest(http.MethodPost, "/", nil)
	bearerOnly.Header.Set("Authorization", "Bearer bearer-token")
	if got := CookieToken(bearerOnly); got != "" {
		t.Fatalf("CookieToken=%q, want empty for bearer-only request", got)
	}
	if got := Token(bearerOnly); got != "bearer-token" {
		t.Fatalf("Token=%q, want bearer fallback", got)
	}
}

func TestCSRFTokenIsUnmodifiedHeaderOnly(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/?csrfToken=query", nil)
	req.Header.Set("Cookie", "csrfToken=cookie")
	if got := CSRFToken(req); got != "" {
		t.Fatalf("CSRFToken=%q, want empty without header", got)
	}
	req.Header.Set(CSRFHeaderName, " exact ")
	if got := CSRFToken(req); got != " exact " {
		t.Fatalf("CSRFToken=%q, want unmodified header value", got)
	}
}
