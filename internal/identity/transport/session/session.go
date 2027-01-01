// Package session is Identity's compatibility surface for the session
// credential wire contract. The cookie name and token extraction live in
// the domain-neutral platform sessiontoken package so platform guards do
// not import identity; these aliases keep existing callers unchanged.
package session

import (
	"net/http"

	"github.com/nasef6464/almeaago/internal/platform/httpguard/sessiontoken"
)

const CookieName = sessiontoken.CookieName

const CSRFHeaderName = sessiontoken.CSRFHeaderName

// CookieToken returns only the session cookie value. It is the ambient
// authority a cross-site request can ride, so CSRF guards key on it rather
// than on Token, which also accepts an explicit Bearer header.
func CookieToken(r *http.Request) string {
	return sessiontoken.CookieToken(r)
}

func Token(r *http.Request) string {
	return sessiontoken.Token(r)
}

// CSRFToken returns the unmodified header for Identity's session verifier.
// Cookies and query parameters are never substitutes for the submitted token.
func CSRFToken(r *http.Request) string {
	return sessiontoken.CSRFToken(r)
}
