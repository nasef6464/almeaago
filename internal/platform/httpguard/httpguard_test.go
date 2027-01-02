package httpguard

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/nasef6464/almeaago/internal/platform/httpguard/sessiontoken"
)

type stubVerifier struct {
	enforced bool
	err      error
	calls    int
}

func (s *stubVerifier) VerifySessionCSRF(_ context.Context, _, _ string) (bool, error) {
	s.calls++
	return s.enforced, s.err
}

func serveCSRF(verifier SessionCSRFVerifier, method, path string, cookie, csrf string) (int, bool) {
	reached := false
	handler := CSRF(verifier)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		reached = true
		w.WriteHeader(http.StatusOK)
	}))
	req := httptest.NewRequest(method, path, nil)
	if cookie != "" {
		req.AddCookie(&http.Cookie{Name: sessiontoken.CookieName, Value: cookie})
	}
	if csrf != "" {
		req.Header.Set("X-CSRF-Token", csrf)
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec.Code, reached
}

func TestCSRFBlocksValidCookieWithBadToken(t *testing.T) {
	verifier := &stubVerifier{enforced: true, err: ErrCSRFBlocked}
	code, reached := serveCSRF(verifier, http.MethodPost, "/api/v1/schools", "session", "wrong")
	if code != http.StatusForbidden || reached {
		t.Fatalf("code=%d reached=%v, want 403 and handler not reached", code, reached)
	}
}

func TestCSRFAllowsValidCookieWithGoodToken(t *testing.T) {
	verifier := &stubVerifier{enforced: true}
	code, reached := serveCSRF(verifier, http.MethodDelete, "/api/v1/schools/x", "session", "good")
	if code != http.StatusOK || !reached {
		t.Fatalf("code=%d reached=%v, want 200 and handler reached", code, reached)
	}
}

func TestCSRFLeavesNoCookieAndSafeMethodsToHandlers(t *testing.T) {
	verifier := &stubVerifier{enforced: true, err: ErrCSRFBlocked}
	if code, reached := serveCSRF(verifier, http.MethodPost, "/api/v1/schools", "", ""); code != http.StatusOK || !reached {
		t.Fatalf("bearer/guest: code=%d reached=%v", code, reached)
	}
	if code, reached := serveCSRF(verifier, http.MethodGet, "/api/v1/schools", "session", ""); code != http.StatusOK || !reached {
		t.Fatalf("safe method: code=%d reached=%v", code, reached)
	}
	if verifier.calls != 0 {
		t.Fatalf("verifier called %d times, want 0", verifier.calls)
	}
}

func TestCSRFExemptsCredentialEntryAndSignedFlows(t *testing.T) {
	verifier := &stubVerifier{enforced: true, err: ErrCSRFBlocked}
	for _, path := range []string{
		"/api/v1/auth/login",
		"/api/v1/auth/register",
		"/api/v1/auth/forgot-password",
		"/api/v1/schools/inquiries",
		"/api/v1/commerce/webhooks/tap",
		"/api/v1/public-assessments/ABC123/start",
	} {
		if code, reached := serveCSRF(verifier, http.MethodPost, path, "stale-session", ""); code != http.StatusOK || !reached {
			t.Fatalf("%s: code=%d reached=%v, want exempt", path, code, reached)
		}
	}
	if verifier.calls != 0 {
		t.Fatalf("verifier called %d times for exempt paths, want 0", verifier.calls)
	}
}

// The public-assessment exemption must match only the two registered
// code-based routes, never the whole prefix: any other unsafe path under
// /api/v1/public-assessments/ (extra segments, unknown action, missing code)
// stays behind the global CSRF check for cookie sessions.
func TestCSRFPublicAssessmentExemptionIsExactRoutesOnly(t *testing.T) {
	exempt := &stubVerifier{enforced: true, err: ErrCSRFBlocked}
	for _, path := range []string{
		"/api/v1/public-assessments/ABC123/start",
		"/api/v1/public-assessments/ABC123/submit",
	} {
		if code, reached := serveCSRF(exempt, http.MethodPost, path, "session", ""); code != http.StatusOK || !reached {
			t.Fatalf("%s: code=%d reached=%v, want exempt", path, code, reached)
		}
	}
	if exempt.calls != 0 {
		t.Fatalf("verifier called %d times for exact public routes, want 0", exempt.calls)
	}

	blocked := &stubVerifier{enforced: true, err: ErrCSRFBlocked}
	for _, path := range []string{
		"/api/v1/public-assessments/ABC123/delete",
		"/api/v1/public-assessments/ABC123/start/extra",
		"/api/v1/public-assessments/start",
		"/api/v1/public-assessments//start",
		"/api/v1/public-assessments/ABC123",
		"/api/v1/public-assessments/",
		"/api/v1/public-assessments",
	} {
		if code, reached := serveCSRF(blocked, http.MethodPost, path, "session", ""); code != http.StatusForbidden || reached {
			t.Fatalf("%s: code=%d reached=%v, want 403 and handler not reached", path, code, reached)
		}
	}
}

func TestCSRFDeadSessionAndInfraFailure(t *testing.T) {
	dead := &stubVerifier{enforced: false}
	if code, reached := serveCSRF(dead, http.MethodPost, "/api/v1/schools", "expired", ""); code != http.StatusOK || !reached {
		t.Fatalf("dead session: code=%d reached=%v, want handler decision", code, reached)
	}
	broken := &stubVerifier{enforced: true, err: errors.New("db down")}
	if code, reached := serveCSRF(broken, http.MethodPost, "/api/v1/schools", "session", "good"); code != http.StatusServiceUnavailable || reached {
		t.Fatalf("infra failure: code=%d reached=%v, want fail-closed 503", code, reached)
	}
}

func TestValidUUID(t *testing.T) {
	for _, value := range []string{
		"a0000000-0000-7000-8000-000000000123",
		"A0000000-0000-7000-8000-000000000123",
	} {
		if !ValidUUID(value) {
			t.Fatalf("ValidUUID(%q)=false", value)
		}
	}
	for _, value := range []string{"", "not-a-uuid", "a0000000000070008000000000000123", "a0000000-0000-7000-8000-00000000012", " a0000000-0000-7000-8000-000000000123 "} {
		if ValidUUID(value) {
			t.Fatalf("ValidUUID(%q)=true", value)
		}
	}
}

func TestUUIDParamsRejectsMalformedDirectorAndAdminIDs(t *testing.T) {
	// Group (inline) middleware runs after routing; router.Use would run
	// before it, with empty URL parameters, and guard nothing.
	router := chi.NewRouter()
	router.Group(func(router chi.Router) {
		router.Use(UUIDParams("schoolId", "studentId", "id"))
		router.Get("/director/schools/{schoolId}/students/{studentId}", func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusOK)
		})
		router.Patch("/admin/users/{id}", func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusOK)
		})
	})

	cases := []struct {
		method, path string
		want         int
	}{
		{http.MethodGet, "/director/schools/not-a-uuid/students/a0000000-0000-7000-8000-000000000123", http.StatusBadRequest},
		{http.MethodGet, "/director/schools/a0000000-0000-7000-8000-000000000123/students/nope", http.StatusBadRequest},
		{http.MethodGet, "/director/schools/a0000000-0000-7000-8000-000000000123/students/a0000000-0000-7000-8000-000000000124", http.StatusOK},
		{http.MethodPatch, "/admin/users/not-a-uuid", http.StatusBadRequest},
		{http.MethodPatch, "/admin/users/a0000000-0000-7000-8000-000000000123", http.StatusOK},
	}
	for _, tc := range cases {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(tc.method, tc.path, nil))
		if rec.Code != tc.want {
			t.Fatalf("%s %s: code=%d want %d", tc.method, tc.path, rec.Code, tc.want)
		}
	}
}

func TestUUIDQueryParamsAllowsAbsentFilterRejectsMalformed(t *testing.T) {
	handler := UUIDQueryParams("classId", "pathId")(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	for path, want := range map[string]int{
		"/students":                    http.StatusOK,
		"/students?classId=":           http.StatusOK,
		"/students?classId=not-a-uuid": http.StatusBadRequest,
		"/students?classId=a0000000-0000-7000-8000-000000000123&classId=not-a-uuid": http.StatusBadRequest,
		"/students?pathId=a0000000-0000-7000-8000-000000000123":                     http.StatusOK,
	} {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != want {
			t.Fatalf("%s: code=%d want %d", path, rec.Code, want)
		}
	}
}

// GuardUUIDs is the mount-level guard httpserver applies to every domain
// router: it must reject malformed id-like path/query values on matched
// routes, leave code-like parameters and unmatched routes alone, and run
// before the handler (hence before auth and any SQL cast).
func TestGuardUUIDsMountedRouter(t *testing.T) {
	reached := false
	sub := chi.NewRouter()
	ok := func(w http.ResponseWriter, _ *http.Request) { reached = true; w.WriteHeader(http.StatusOK) }
	sub.Get("/{schoolId}/students/{studentId}", ok)
	sub.Post("/public/{code}/start", ok)
	sub.Post("/webhooks/{provider}", ok)
	sub.Get("/join/{code}", ok)
	sub.Get("/import-batches/{batchCode}", ok)
	root := chi.NewRouter()
	root.Mount("/api/v1/schools", GuardUUIDs(sub))

	const good = "a0000000-0000-7000-8000-000000000123"
	cases := []struct {
		method, path string
		want         int
	}{
		{http.MethodGet, "/api/v1/schools/not-a-uuid/students/" + good, http.StatusBadRequest},
		{http.MethodGet, "/api/v1/schools/" + good + "/students/nope", http.StatusBadRequest},
		{http.MethodGet, "/api/v1/schools/" + good + "/students/" + good, http.StatusOK},
		{http.MethodHead, "/api/v1/schools/not-a-uuid/students/" + good, http.StatusBadRequest},
		{http.MethodPost, "/api/v1/schools/public/ABC123/start", http.StatusOK},
		{http.MethodGet, "/api/v1/schools/join/ABC123", http.StatusOK},
		{http.MethodGet, "/api/v1/schools/import-batches/QF7LIVE-ABC123", http.StatusOK},
		{http.MethodPost, "/api/v1/schools/webhooks/tap?chargeId=chg_123", http.StatusOK},
		{http.MethodGet, "/api/v1/schools/" + good + "/students/" + good + "?classId=bad", http.StatusBadRequest},
		{http.MethodGet, "/api/v1/schools/" + good + "/students/" + good + "?classId=", http.StatusOK},
		{http.MethodGet, "/api/v1/schools/unknown/route", http.StatusNotFound},
		{http.MethodDelete, "/api/v1/schools/not-a-uuid/students/" + good, http.StatusMethodNotAllowed},
	}
	for _, tc := range cases {
		reached = false
		rec := httptest.NewRecorder()
		root.ServeHTTP(rec, httptest.NewRequest(tc.method, tc.path, nil))
		if rec.Code != tc.want {
			t.Fatalf("%s %s: code=%d want %d", tc.method, tc.path, rec.Code, tc.want)
		}
		if tc.want == http.StatusBadRequest && reached {
			t.Fatalf("%s %s: handler reached despite malformed UUID", tc.method, tc.path)
		}
	}
}
