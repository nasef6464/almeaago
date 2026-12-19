package identityhttp

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/nasef6464/almeaago/internal/identity/application"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
)

func TestSessionCookieSecurityFollowsCookieSecurePolicy(t *testing.T) {
	cases := []struct {
		name     string
		secure   bool
		sameSite http.SameSite
	}{
		{"https deployment", true, http.SameSiteNoneMode},
		{"local HTTP", false, http.SameSiteLaxMode},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			h := &Handler{cookieSecure: tc.secure}
			rec := httptest.NewRecorder()
			h.setSessionCookie(rec, application.AuthResult{SessionToken: "token", ExpiresAt: time.Now().Add(time.Hour)})
			cookies := rec.Result().Cookies()
			if len(cookies) != 1 {
				t.Fatalf("want one cookie, got %d", len(cookies))
			}
			cookie := cookies[0]
			if cookie.Name != identitysession.CookieName || !cookie.HttpOnly {
				t.Fatalf("unexpected session cookie: %+v", cookie)
			}
			if cookie.Secure != tc.secure {
				t.Fatalf("Secure = %v, want %v", cookie.Secure, tc.secure)
			}
			if cookie.SameSite != tc.sameSite {
				t.Fatalf("SameSite = %v, want %v", cookie.SameSite, tc.sameSite)
			}
		})
	}
}
