// Package sessiontoken holds the domain-neutral wire contract for session
// credentials: the session cookie name and extraction of the session and
// CSRF tokens from a request. It lives in platform so cross-cutting guards
// (the global CSRF middleware) and the identity domain can both depend on
// it without platform importing identity. Token validation stays with
// identity; this package only reads what the client presented.
package sessiontoken

import (
	"net/http"
	"strings"
)

// CookieName is the session cookie carrying the ambient authority a
// cross-site request can ride.
const CookieName = "almeaa_access_token"

// CSRFHeaderName is the header a cookie-authenticated unsafe request must
// use to present its CSRF token.
const CSRFHeaderName = "X-CSRF-Token"

// CookieToken returns only the session cookie value. It is the ambient
// authority a cross-site request can ride, so CSRF guards key on it rather
// than on Token, which also accepts an explicit Bearer header.
func CookieToken(r *http.Request) string {
	if cookie, err := r.Cookie(CookieName); err == nil {
		return strings.TrimSpace(cookie.Value)
	}
	return ""
}

// Token returns the session cookie value, falling back to an explicit
// Bearer authorization header.
func Token(r *http.Request) string {
	if value := CookieToken(r); value != "" {
		return value
	}

	authorization := strings.TrimSpace(r.Header.Get("Authorization"))
	if authorization == "" {
		return ""
	}
	parts := strings.Fields(authorization)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
		return ""
	}
	return strings.TrimSpace(parts[1])
}

// CSRFToken returns the unmodified header for Identity's session verifier.
// Cookies and query parameters are never substitutes for the submitted token.
func CSRFToken(r *http.Request) string {
	return r.Header.Get(CSRFHeaderName)
}
