package aihttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
)

// csrfEnforcingAuthStub authenticates only the synthetic session cookie and
// accepts only one CSRF token, mirroring identity.Service.VerifyCSRF.
type csrfEnforcingAuthStub struct{}

func (csrfEnforcingAuthStub) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	if token != "synthetic-session" {
		return identityapp.Authenticated{}, errors.New("invalid session")
	}
	return identityapp.Authenticated{User: identity.User{
		ID:    "student-csrf",
		Roles: []identity.Role{identity.RoleStudent},
	}}, nil
}

func (csrfEnforcingAuthStub) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "synthetic-csrf" {
		return errors.New("invalid csrf")
	}
	return nil
}

// A logged-in student's chat request is attributed to their account and
// consumes their quota, so a cross-site POST carrying only the session
// cookie (SameSite=None in production) must be rejected without CSRF.
// Guests keep working without a token.
func TestStudentChatRequiresCSRFWhenAuthenticated(t *testing.T) {
	service := aiapp.NewService(dummyAIRepo{}, nil, nil, nil, aiapp.Config{
		PerMinuteLimit: 10,
		CacheTTL:       10 * time.Minute,
	})
	handler := New(service, csrfEnforcingAuthStub{})

	send := func(cookie bool, csrf string) int {
		req := httptest.NewRequest(http.MethodPost, "/chat",
			strings.NewReader(`{"message":"اشرح الكسور"}`))
		if cookie {
			req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "synthetic-session"})
		}
		if csrf != "" {
			req.Header.Set("X-CSRF-Token", csrf)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec.Code
	}

	if code := send(true, ""); code != http.StatusForbidden {
		t.Fatalf("authenticated without CSRF: want 403, got %d", code)
	}
	if code := send(true, "wrong-csrf"); code != http.StatusForbidden {
		t.Fatalf("authenticated with wrong CSRF: want 403, got %d", code)
	}
	if code := send(true, "synthetic-csrf"); code != http.StatusOK {
		t.Fatalf("authenticated with CSRF: want 200, got %d", code)
	}
	if code := send(false, ""); code != http.StatusOK {
		t.Fatalf("guest without CSRF: want 200, got %d", code)
	}
}

// The question assistant is an authenticated POST that records an AI
// interaction against the student; it must enforce CSRF like every other
// authenticated mutation in this handler.
func TestQuestionAssistantRequiresCSRF(t *testing.T) {
	service := aiapp.NewService(dummyAIRepo{}, nil, nil, nil, aiapp.Config{
		PerMinuteLimit: 10,
		CacheTTL:       10 * time.Minute,
	})
	handler := New(service, csrfEnforcingAuthStub{})

	send := func(csrf string) int {
		req := httptest.NewRequest(http.MethodPost, "/question-assistant",
			strings.NewReader(`{"questionId":"q-1","helpLevel":"hint","message":"اشرح"}`))
		req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "synthetic-session"})
		if csrf != "" {
			req.Header.Set("X-CSRF-Token", csrf)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec.Code
	}

	if code := send(""); code != http.StatusForbidden {
		t.Fatalf("authenticated without CSRF: want 403, got %d", code)
	}
	if code := send("synthetic-csrf"); code != http.StatusOK {
		t.Fatalf("authenticated with CSRF: want 200, got %d", code)
	}
}
