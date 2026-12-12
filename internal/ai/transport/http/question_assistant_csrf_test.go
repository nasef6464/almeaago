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
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type countingAIRepo struct {
	dummyAIRepo
	interactions *int
}

func (r countingAIRepo) InsertInteraction(context.Context, ai.Interaction) error {
	*r.interactions++
	return nil
}

type questionAssistantAuthStub struct{ validToken string }

func (s questionAssistantAuthStub) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{
		User: identity.User{ID: "student-123", Roles: []identity.Role{identity.RoleStudent}},
	}, nil
}

func (s questionAssistantAuthStub) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != s.validToken {
		return errors.New("invalid csrf token")
	}
	return nil
}

func TestQuestionAssistantRequiresCSRFToken(t *testing.T) {
	body := []byte(`{"questionId":"q-456","helpLevel":"steps","message":"اشرح لي"}`)
	newHandler := func(interactions *int) http.Handler {
		service := aiapp.NewService(
			countingAIRepo{interactions: interactions}, nil, nil, nil,
			aiapp.Config{PerMinuteLimit: 10, CacheTTL: 10 * time.Minute},
		)
		return New(service, questionAssistantAuthStub{validToken: "valid-token"})
	}

	for _, token := range []string{"", "forged-token"} {
		interactions := 0
		req := httptest.NewRequest(http.MethodPost, "/question-assistant", bytes.NewReader(body))
		if token != "" {
			req.Header.Set("X-CSRF-Token", token)
		}
		rec := httptest.NewRecorder()
		newHandler(&interactions).ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Errorf("token %q: expected 403, got %d: %s", token, rec.Code, rec.Body.String())
		}
		if interactions != 0 {
			t.Errorf("token %q: AI interaction recorded despite missing CSRF verification", token)
		}
	}

	interactions := 0
	req := httptest.NewRequest(http.MethodPost, "/question-assistant", bytes.NewReader(body))
	req.Header.Set("X-CSRF-Token", "valid-token")
	rec := httptest.NewRecorder()
	newHandler(&interactions).ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("valid token: expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
}
