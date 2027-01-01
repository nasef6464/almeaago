// Package httpguard holds cross-cutting HTTP guards that must not depend on
// any single domain: the global CSRF middleware and UUID parameter checks.
package httpguard

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/nasef6464/almeaago/internal/platform/httpguard/sessiontoken"
)

// ErrCSRFBlocked marks a request whose session cookie is valid but whose
// X-CSRF-Token header does not match that session.
var ErrCSRFBlocked = errors.New("invalid csrf token")

// SessionCSRFVerifier reports whether a session token identifies a live
// session (enforced) and whether the presented CSRF token matches it.
// enforced=false means there is no ambient cookie authority to protect
// (unknown, expired, or revoked session); the request is left for the
// handler, which will answer 401 or serve its public flow. Any other error
// fails closed.
type SessionCSRFVerifier interface {
	VerifySessionCSRF(ctx context.Context, sessionToken, csrfToken string) (enforced bool, err error)
}

// csrfExemptPaths are the only unsafe-method routes a valid session cookie
// may reach without a CSRF token. Each entry is a flow that by design runs
// before or outside a session: credential entry (a stale cookie must not
// lock a user out of signing in again), signed provider webhooks, the public
// school inquiry form, and code-based public assessment sessions. Adding an
// entry here requires the same justification in
// scripts/engineering/csrf-coverage.mjs, whose guard fails on drift.
var csrfExemptPaths = map[string]bool{
	"/api/v1/auth/register":             true,
	"/api/v1/auth/login":                true,
	"/api/v1/auth/login/national-id":    true,
	"/api/v1/auth/login/phone-password": true,
	"/api/v1/auth/whatsapp/start":       true,
	"/api/v1/auth/whatsapp/verify":      true,
	"/api/v1/auth/forgot-password":      true,
	"/api/v1/auth/reset-password":       true,
	"/api/v1/auth/email/verify":         true,
	"/api/v1/auth/dev-login":            true,
	"/api/v1/schools/inquiries":         true,
}

// csrfExemptPatterns are exact route shapes with one named segment. The
// public-assessment exemption covers only the two registered code-based
// routes; it is deliberately not a prefix, so any other unsafe path under
// /api/v1/public-assessments/ (unknown action, extra segment, missing code)
// stays behind the global CSRF check.
var csrfExemptPatterns = []string{
	"/api/v1/public-assessments/{code}/start",
	"/api/v1/public-assessments/{code}/submit",
}

var csrfExemptPrefixes = []string{
	"/api/v1/commerce/webhooks/",
	// Development-only local media: signed expiring capability is authority.
	"/api/v1/dev-media/",
}

func csrfExempt(path string) bool {
	if csrfExemptPaths[path] {
		return true
	}
	for _, pattern := range csrfExemptPatterns {
		if matchExemptPattern(pattern, path) {
			return true
		}
	}
	for _, prefix := range csrfExemptPrefixes {
		if strings.HasPrefix(path, prefix) {
			return true
		}
	}
	return false
}

// matchExemptPattern reports whether path matches pattern segment for
// segment, where a "{name}" pattern segment matches exactly one non-empty
// path segment and every other segment must be identical.
func matchExemptPattern(pattern, path string) bool {
	patternSegments := strings.Split(pattern, "/")
	pathSegments := strings.Split(path, "/")
	if len(patternSegments) != len(pathSegments) {
		return false
	}
	for i, segment := range patternSegments {
		if strings.HasPrefix(segment, "{") && strings.HasSuffix(segment, "}") {
			if pathSegments[i] == "" {
				return false
			}
			continue
		}
		if segment != pathSegments[i] {
			return false
		}
	}
	return true
}

func unsafeMethod(method string) bool {
	switch method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return false
	default:
		return true
	}
}

// CSRF is the global backstop behind the per-handler VerifyCSRF checks,
// which stay in place as defense in depth. It only acts when the request
// carries the session cookie: that cookie is the ambient authority a
// cross-site form can ride. Bearer-only requests carry no ambient authority
// and are left to the handlers, exactly as before. A nil verifier disables
// the middleware (used by tests that mount partial dependencies).
func CSRF(verifier SessionCSRFVerifier) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if verifier == nil || !unsafeMethod(r.Method) || csrfExempt(r.URL.Path) {
				next.ServeHTTP(w, r)
				return
			}
			cookieToken := sessiontoken.CookieToken(r)
			if cookieToken == "" {
				next.ServeHTTP(w, r)
				return
			}
			enforced, err := verifier.VerifySessionCSRF(r.Context(), cookieToken, sessiontoken.CSRFToken(r))
			if err != nil {
				if errors.Is(err, ErrCSRFBlocked) {
					writeGuardError(w, http.StatusForbidden, "Invalid CSRF token")
					return
				}
				writeGuardError(w, http.StatusServiceUnavailable, "Authentication service unavailable")
				return
			}
			_ = enforced // enforced=false: no live session; handler decides.
			next.ServeHTTP(w, r)
		})
	}
}

func writeGuardError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "private, no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"message": message})
}
