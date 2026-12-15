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
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
)

// chatRecordingRepo records every AI interaction the service persists, so a
// test can prove whether a request reached the (paid) service and under
// whose identity.
type chatRecordingRepo struct {
	dummyAIRepo
	interactions *[]ai.Interaction
}

func (r chatRecordingRepo) InsertInteraction(_ context.Context, item ai.Interaction) error {
	*r.interactions = append(*r.interactions, item)
	return nil
}

// Student chat no longer inserts directly: the accounting slice reserves
// usage first. Record the reservation as the interaction it will become so
// the CSRF assertions still prove reach and identity.
func (r chatRecordingRepo) ReserveChatUsage(ctx context.Context, req ai.ChatUsageReservationRequest) (ai.ChatUsageReservation, error) {
	*r.interactions = append(*r.interactions, ai.Interaction{UserID: req.UserID})
	return r.dummyAIRepo.ReserveChatUsage(ctx, req)
}

type studentChatAuthStub struct{}

func (studentChatAuthStub) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	if token != "valid-session" {
		return identityapp.Authenticated{}, errors.New("invalid session")
	}
	return identityapp.Authenticated{
		User: identity.User{ID: "student-123", Roles: []identity.Role{identity.RoleStudent}},
	}, nil
}

func (studentChatAuthStub) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "valid-token" {
		return errors.New("invalid csrf token")
	}
	return nil
}

// POST /chat is guest-capable, but once a session cookie authenticates the
// request it is attributed to that student and spends their quota/cost, so
// it must verify CSRF (the production cookie is SameSite=None). Guests and
// invalid sessions keep the anonymous path unchanged.
func TestStudentChatRequiresCSRFWhenSessionPresent(t *testing.T) {
	body := []byte(`{"message":"اشرح لي الكسور"}`)
	newHandler := func(interactions *[]ai.Interaction) http.Handler {
		service := aiapp.NewService(
			chatRecordingRepo{interactions: interactions}, nil, nil, nil,
			aiapp.Config{PerMinuteLimit: 10, CacheTTL: 10 * time.Minute},
		)
		return New(service, studentChatAuthStub{})
	}
	send := func(sessionCookie, csrfToken string) (*httptest.ResponseRecorder, []ai.Interaction) {
		var interactions []ai.Interaction
		req := httptest.NewRequest(http.MethodPost, "/chat", bytes.NewReader(body))
		req.RemoteAddr = "203.0.113.10:41001"
		if sessionCookie != "" {
			req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: sessionCookie})
		}
		if csrfToken != "" {
			req.Header.Set("X-CSRF-Token", csrfToken)
		}
		rec := httptest.NewRecorder()
		newHandler(&interactions).ServeHTTP(rec, req)
		return rec, interactions
	}

	for _, csrfToken := range []string{"", "forged-token"} {
		rec, interactions := send("valid-session", csrfToken)
		if rec.Code != http.StatusForbidden {
			t.Errorf("session with CSRF token %q: expected 403, got %d: %s", csrfToken, rec.Code, rec.Body.String())
		}
		if len(interactions) != 0 {
			t.Errorf("session with CSRF token %q: AI service reached despite missing CSRF verification", csrfToken)
		}
	}

	rec, interactions := send("valid-session", "valid-token")
	if rec.Code != http.StatusOK {
		t.Fatalf("session with valid CSRF token: expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if len(interactions) != 1 || interactions[0].UserID != "student-123" {
		t.Fatalf("session with valid CSRF token: expected one interaction for student-123, got %+v", interactions)
	}

	for _, sessionCookie := range []string{"", "invalid-session"} {
		rec, interactions := send(sessionCookie, "")
		if rec.Code != http.StatusOK {
			t.Fatalf("guest (cookie %q): expected 200, got %d: %s", sessionCookie, rec.Code, rec.Body.String())
		}
		if len(interactions) != 1 || interactions[0].UserID != "" {
			t.Fatalf("guest (cookie %q): expected one anonymous interaction, got %+v", sessionCookie, interactions)
		}
	}
}
