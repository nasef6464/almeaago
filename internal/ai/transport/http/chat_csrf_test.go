package aihttp

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	"github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
)

type chatCSRFStub struct{}

func (chatCSRFStub) Authenticate(_ context.Context, _ string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{User: domain.User{ID: "student-1", Roles: []domain.Role{domain.RoleStudent}}}, nil
}

func (chatCSRFStub) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "good-csrf" {
		return errors.New("invalid csrf")
	}
	return nil
}

func TestStudentChatRequiresCSRFOnlyForCookieSession(t *testing.T) {
	service := aiapp.NewService(dummyAIRepo{}, nil, nil, nil, aiapp.Config{
		PerMinuteLimit: 10,
		CacheTTL:       10 * time.Minute,
	})
	handler := New(service, chatCSRFStub{})
	body := []byte(`{"message":"اشرح لي الكسور"}`)

	// Live session cookie without CSRF: blocked before acting as the student.
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/chat", bytes.NewReader(body))
	req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "session"})
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("cookie without csrf: code=%d body=%s", rec.Code, rec.Body.String())
	}

	// Same cookie with the matching token: allowed.
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/chat", bytes.NewReader(body))
	req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "session"})
	req.Header.Set("X-CSRF-Token", "good-csrf")
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("cookie with csrf: code=%d body=%s", rec.Code, rec.Body.String())
	}

	// Guest chat (no cookie) stays open.
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/chat", bytes.NewReader(body))
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("guest: code=%d body=%s", rec.Code, rec.Body.String())
	}
}
