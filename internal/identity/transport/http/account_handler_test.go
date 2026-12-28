package identityhttp

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/nasef6464/almeaago/internal/identity/application"
	"github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

type httpAccountStubRepo struct {
	application.Repository
	user             domain.User
	session          domain.Session
	revokedSessionID string
}

func (r *httpAccountStubRepo) UserByID(context.Context, string) (domain.User, error) {
	return r.user, nil
}
func (r *httpAccountStubRepo) SessionByTokenHash(_ context.Context, hash string) (domain.Session, domain.User, error) {
	if hash != r.session.TokenHash {
		return domain.Session{}, domain.User{}, domain.ErrNotFound
	}
	return r.session, r.user, nil
}
func (r *httpAccountStubRepo) UpdateSelfProfile(_ context.Context, _ string, input domain.SelfProfileUpdate) (domain.User, error) {
	if input.Name != nil {
		r.user.Name = *input.Name
	}
	if input.AcademicStage != nil {
		r.user.AcademicStage = *input.AcademicStage
	}
	if input.ClassNumber != nil {
		r.user.ClassNumber = *input.ClassNumber
	}
	if input.SchoolName != nil {
		r.user.SchoolName = *input.SchoolName
	}
	return r.user, nil
}
func (r *httpAccountStubRepo) UpdateSelfIdentity(context.Context, string, domain.SelfIdentityUpdate) (domain.User, error) {
	return r.user, nil
}
func (r *httpAccountStubRepo) ChangeOwnPassword(_ context.Context, _, _ string, hash string, currentSessionID string, _ time.Time) error {
	r.user.PasswordHash = hash
	r.revokedSessionID = currentSessionID
	return nil
}

func TestChangeMyPasswordHTTPContracts(t *testing.T) {
	oldHash, err := security.HashPassword("OldPass123!")
	if err != nil {
		t.Fatal(err)
	}
	rawToken := "session-raw-token"
	csrfToken := "csrf-raw-token"
	repo := &httpAccountStubRepo{
		user: domain.User{
			ID:           "user-1",
			Email:        "student@example.test",
			Name:         "طالب",
			Status:       "active",
			PasswordHash: oldHash,
			Roles:        []domain.Role{domain.RoleStudent},
		},
		session: domain.Session{
			ID:        "sess-1",
			UserID:    "user-1",
			TokenHash: security.DigestToken(rawToken),
			CSRFHash:  security.DigestToken(csrfToken),
			ExpiresAt: time.Now().Add(time.Hour),
		},
	}
	svc := application.NewService(repo)
	acct := application.NewAccountService(repo)
	h := New(svc, false, Options{Account: acct})

	// 1. Unauthenticated -> 401
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/me/password", strings.NewReader(`{"currentPassword":"OldPass123!","newPassword":"NewPass123!"}`)))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated expected 401, got %d", rec.Code)
	}

	// 2. Missing CSRF -> 403
	rec = httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/me/password", strings.NewReader(`{"currentPassword":"OldPass123!","newPassword":"NewPass123!"}`))
	req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: rawToken})
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("missing CSRF expected 403, got %d", rec.Code)
	}

	// 3. Wrong current password -> 401
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/me/password", strings.NewReader(`{"currentPassword":"Wrong123!","newPassword":"NewPass123!"}`))
	req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: rawToken})
	req.Header.Set("X-CSRF-Token", csrfToken)
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("wrong current password expected 401, got %d", rec.Code)
	}

	// 4. Weak password -> 400
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/me/password", strings.NewReader(`{"currentPassword":"OldPass123!","newPassword":"123"}`))
	req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: rawToken})
	req.Header.Set("X-CSRF-Token", csrfToken)
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("weak password expected 400, got %d", rec.Code)
	}

	// 5. Success -> 200 and new password verifies
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/me/password", strings.NewReader(`{"currentPassword":"OldPass123!","newPassword":"NewPass123!"}`))
	req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: rawToken})
	req.Header.Set("X-CSRF-Token", csrfToken)
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("valid password change expected 200, got %d body=%s", rec.Code, rec.Body.String())
	}
	if !security.VerifyPassword(repo.user.PasswordHash, "NewPass123!") || repo.revokedSessionID != "sess-1" {
		t.Fatalf("password not updated or session id not forwarded")
	}
}

func TestNullableJSONStringDistinguishesNullAndString(t *testing.T) {
	value, ok := nullableJSONString(json.RawMessage(`"0501234567"`))
	if !ok || value == nil || *value != "0501234567" {
		t.Fatalf("unexpected string parse value=%v ok=%v", value, ok)
	}

	value, ok = nullableJSONString(json.RawMessage("null"))
	if !ok || value != nil {
		t.Fatalf("expected explicit null, value=%v ok=%v", value, ok)
	}
}

func TestNullableJSONStringRejectsNonString(t *testing.T) {
	if _, ok := nullableJSONString(json.RawMessage("123")); ok {
		t.Fatal("numeric identity value must be rejected")
	}
}
