package aihttp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

type httpAuthStub struct {
	users map[string]identityapp.Authenticated
	csrf  map[string]string
}

func (a httpAuthStub) Authenticate(_ context.Context, rawToken string) (identityapp.Authenticated, error) {
	if auth, ok := a.users[rawToken]; ok {
		return auth, nil
	}
	return identityapp.Authenticated{}, errors.New("unauthorized")
}

func (a httpAuthStub) VerifyCSRF(auth identityapp.Authenticated, rawToken string) error {
	if rawToken == "" || rawToken != a.csrf[auth.User.ID] {
		return errors.New("invalid csrf")
	}
	return nil
}

type httpOpsStub struct{}

func (httpOpsStub) Readiness(context.Context, identity.User) (operations.Readiness, error) {
	return operations.Readiness{Status: "ready", Dependencies: operations.DependencyHealth{Postgres: true, Redis: true}}, nil
}

func TestAdminCopilotToolsHTTPEndpoints(t *testing.T) {
	service := aiapp.NewServiceWithOperations(dummyAIRepo{}, nil, nil, nil, httpOpsStub{}, aiapp.Config{})
	auth := httpAuthStub{
		users: map[string]identityapp.Authenticated{
			"admin-tok":   {User: identity.User{ID: "adm-1", Roles: []identity.Role{identity.RoleAdmin}}},
			"student-tok": {User: identity.User{ID: "stu-1", Roles: []identity.Role{identity.RoleStudent}}},
		},
		csrf: map[string]string{"adm-1": "csrf-ok", "stu-1": "csrf-stu"},
	}
	h := New(service, auth)

	// 1. Student rejected 403 on GET /admin/copilot/tools
	req := httptest.NewRequest(http.MethodGet, "/admin/copilot/tools", nil)
	req.Header.Set("Authorization", "Bearer student-tok")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for student on /admin/copilot/tools, got %d", rec.Code)
	}

	// 2. Admin gets 200 with 6 tools
	req = httptest.NewRequest(http.MethodGet, "/admin/copilot/tools", nil)
	req.Header.Set("Authorization", "Bearer admin-tok")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for admin on /admin/copilot/tools, got %d body=%s", rec.Code, rec.Body.String())
	}
	var toolsBody struct {
		Tools []map[string]any `json:"tools"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &toolsBody); err != nil || len(toolsBody.Tools) != 6 {
		t.Fatalf("expected 6 tools, got err=%v body=%s", err, rec.Body.String())
	}

	// 3. Unknown field rejected 400 by strict JSON decoder
	req = httptest.NewRequest(http.MethodPost, "/admin/copilot", bytes.NewBufferString(`{"tool":"ops.readiness","extra":"bad"}`))
	req.Header.Set("Authorization", "Bearer admin-tok")
	req.Header.Set("X-CSRF-Token", "csrf-ok")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for unknown field, got %d", rec.Code)
	}

	// 4. Deterministic tool execution returns 200
	req = httptest.NewRequest(http.MethodPost, "/admin/copilot", bytes.NewBufferString(`{"tool":"ops.readiness"}`))
	req.Header.Set("Authorization", "Bearer admin-tok")
	req.Header.Set("X-CSRF-Token", "csrf-ok")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(`"deterministic-tool"`)) {
		t.Fatalf("expected 200 deterministic-tool, got %d body=%s", rec.Code, rec.Body.String())
	}
}
