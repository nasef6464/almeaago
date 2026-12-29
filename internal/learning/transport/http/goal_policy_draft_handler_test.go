package learninghttp

import (
	"context"
	"errors"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type draftAuth struct {
	actor identity.User
	csrf  bool
}

func (a draftAuth) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{User: a.actor}, nil
}
func (a draftAuth) VerifyCSRF(identityapp.Authenticated, string) error {
	if !a.csrf {
		return errors.New("bad csrf")
	}
	return nil
}

type draftWriter struct{ calls int }

func (w *draftWriter) CreateGoalPolicyDraft(_ context.Context, _ string, in learningapp.GoalPolicyDraftInput) (learningapp.GoalPolicyDraft, error) {
	w.calls++
	return learningapp.GoalPolicyDraft{Status: "draft", PathID: in.PathID}, nil
}
func TestGoalPolicyDraftHTTP(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000001"
	const skill = "00000000-0000-4000-8000-000000000002"
	body := `{"pathId":"` + id + `","minimumEvidence":3,"maxEvidenceAgeDays":30,"skills":[{"skillId":"` + skill + `","weight":2}]}`
	for _, tc := range []struct {
		name          string
		role          identity.Role
		csrf          bool
		body          string
		status, calls int
	}{
		{"admin", identity.RoleAdmin, true, body, 201, 1},
		{"student", identity.RoleStudent, true, body, 403, 0},
		{"csrf", identity.RoleAdmin, false, body, 403, 0},
		{"unknown field", identity.RoleAdmin, true, strings.TrimSuffix(body, "}") + `,"publishedAt":"now"}`, 400, 0},
		{"duplicate", identity.RoleAdmin, true, strings.Replace(body, "]", `,{"skillId":"`+skill+`","weight":2}]`, 1), 400, 0},
		{"multiple documents", identity.RoleAdmin, true, body + "{}", 400, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			writer := &draftWriter{}
			auth := draftAuth{actor: identity.User{ID: id, Roles: []identity.Role{tc.role}}, csrf: tc.csrf}
			h := NewMasteryWithGoalCoverage(nil, nil, nil, auth, learningapp.NewGoalPolicyDraftService(writer))
			r := httptest.NewRequest(http.MethodPost, "/goal-policy-drafts", strings.NewReader(tc.body))
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != tc.status || writer.calls != tc.calls {
				t.Fatalf("%d %s calls=%d", w.Code, w.Body.String(), writer.calls)
			}
		})
	}
}
