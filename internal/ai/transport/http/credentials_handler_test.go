package aihttp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	"github.com/nasef6464/almeaago/internal/ai/credential"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type credAuthStub struct {
	users map[string]identity.User
}

func (a *credAuthStub) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	u, ok := a.users[token]
	if !ok {
		return identityapp.Authenticated{}, errors.New("unauthorized")
	}
	return identityapp.Authenticated{User: u}, nil
}

func (a *credAuthStub) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "csrf-ok" {
		return errors.New("invalid csrf")
	}
	return nil
}

type httpCredStoreStub struct {
	rows []ai.ProviderCredential
}

func (s *httpCredStoreStub) ListProviderCredentials(_ context.Context, provider ai.Provider) ([]ai.ProviderCredential, error) {
	out := make([]ai.ProviderCredential, 0, len(s.rows))
	for _, row := range s.rows {
		if row.Provider == provider {
			out = append(out, row)
		}
	}
	return out, nil
}

func (s *httpCredStoreStub) CreateProviderCredential(_ context.Context, _ string, provider ai.Provider, w ai.ProviderCredentialWrite) (ai.ProviderCredential, error) {
	row := ai.ProviderCredential{
		ID:               "11111111-1111-1111-1111-111111111111",
		Provider:         provider,
		Label:            w.Label,
		KeyHint:          w.Hint,
		SecretCiphertext: w.Ciphertext,
		Priority:         w.Priority,
		Enabled:          w.Enabled,
		CreatedAt:        time.Now().UTC(),
		UpdatedAt:        time.Now().UTC(),
	}
	s.rows = append(s.rows, row)
	return row, nil
}

func (s *httpCredStoreStub) UpdateProviderCredential(_ context.Context, _ string, provider ai.Provider, id string, u ai.ProviderCredentialUpdate) (ai.ProviderCredential, error) {
	for i := range s.rows {
		if s.rows[i].ID == id && s.rows[i].Provider == provider {
			if u.ExpectedUpdatedAt != nil && !s.rows[i].UpdatedAt.Equal(*u.ExpectedUpdatedAt) {
				return ai.ProviderCredential{}, aiapp.ErrConflict
			}
			s.rows[i].Label = u.Label
			s.rows[i].Priority = u.Priority
			s.rows[i].Enabled = u.Enabled
			s.rows[i].UpdatedAt = s.rows[i].UpdatedAt.Add(time.Second)
			return s.rows[i], nil
		}
	}
	return ai.ProviderCredential{}, aiapp.ErrNotFound
}

func (s *httpCredStoreStub) DeleteProviderCredential(_ context.Context, _ string, provider ai.Provider, id string) error {
	for i := range s.rows {
		if s.rows[i].ID == id && s.rows[i].Provider == provider {
			s.rows = append(s.rows[:i], s.rows[i+1:]...)
			return nil
		}
	}
	return aiapp.ErrNotFound
}

func (s *httpCredStoreStub) ClaimProviderCredential(context.Context, string, ai.Provider, time.Time, time.Time) (ai.ProviderCredential, error) {
	return ai.ProviderCredential{}, ai.ErrNotFound
}
func (s *httpCredStoreStub) RecordProviderCredentialSuccess(context.Context, string, time.Time, time.Time) error {
	return nil
}

func (s *httpCredStoreStub) RecordProviderCredentialFailure(context.Context, string, string, *time.Time, time.Time, time.Time) error {
	return nil
}

func TestAdminProviderCredentialEndpointsRBACAndRedaction(t *testing.T) {
	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	store := &httpCredStoreStub{}
	service := aiapp.NewService(nil, nil, nil, nil, aiapp.Config{})
	service.WithProviderCredentials(store, box)

	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}

	handler := New(service, &credAuthStub{users: map[string]identity.User{"admin": admin, "student": student}})

	// Non-admin must be rejected.
	req := httptest.NewRequest(http.MethodGet, "/admin/providers/gemini/credentials", nil)
	req.Header.Set("Authorization", "Bearer student")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("student GET expected 403, got %d", rec.Code)
	}

	// Strict JSON rejects unknown fields.
	badBody := `{"label":"k1","apiKey":"secret-key-9999","extra":"nope"}`
	req = httptest.NewRequest(http.MethodPost, "/admin/providers/gemini/credentials", strings.NewReader(badBody))
	req.Header.Set("Authorization", "Bearer admin")
	req.Header.Set("X-CSRF-Token", "csrf-ok")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("unknown field POST expected 400, got %d (%s)", rec.Code, rec.Body.String())
	}

	// Valid create returns 201 without plaintext key or ciphertext.
	createBody, _ := json.Marshal(map[string]any{"requestId": "11111111-1111-1111-1111-111111111111", "label": "primary", "apiKey": "AIzaSy-secret-key-9999", "priority": 10})
	req = httptest.NewRequest(http.MethodPost, "/admin/providers/gemini/credentials", bytes.NewReader(createBody))
	req.Header.Set("Authorization", "Bearer admin")
	req.Header.Set("X-CSRF-Token", "csrf-ok")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("admin POST expected 201, got %d (%s)", rec.Code, rec.Body.String())
	}
	raw := rec.Body.String()
	for _, forbidden := range []string{"AIzaSy-secret-key-9999", "secretCiphertext", "encrypted_key", "v1:"} {
		if strings.Contains(raw, forbidden) {
			t.Fatalf("response leaked %q: %s", forbidden, raw)
		}
	}
	if !strings.Contains(raw, `"keyHint":"…9999"`) {
		t.Fatalf("expected keyHint in response: %s", raw)
	}

	// List returns item without ciphertext.
	req = httptest.NewRequest(http.MethodGet, "/admin/providers/gemini/credentials", nil)
	req.Header.Set("Authorization", "Bearer admin")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "v1:") {
		t.Fatalf("admin GET failed or leaked ciphertext: %d %s", rec.Code, rec.Body.String())
	}

	// PATCH omitting enabled must be rejected with 400 (never silently disable).
	req = httptest.NewRequest(http.MethodPatch, "/admin/providers/gemini/credentials/11111111-1111-1111-1111-111111111111", strings.NewReader(`{"label":"oops","priority":10}`))
	req.Header.Set("Authorization", "Bearer admin")
	req.Header.Set("X-CSRF-Token", "csrf-ok")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest || !store.rows[0].Enabled {
		t.Fatalf("missing enabled PATCH expected 400 preserving enabled=true, got %d enabled=%v", rec.Code, store.rows[0].Enabled)
	}

	// Stale expectedUpdatedAt must return 409 Conflict without overwriting.
	staleBody := `{"label":"stale-write","priority":99,"enabled":false,"expectedUpdatedAt":"2020-01-01T00:00:00Z"}`
	req = httptest.NewRequest(http.MethodPatch, "/admin/providers/gemini/credentials/11111111-1111-1111-1111-111111111111", strings.NewReader(staleBody))
	req.Header.Set("Authorization", "Bearer admin")
	req.Header.Set("X-CSRF-Token", "csrf-ok")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusConflict || !store.rows[0].Enabled {
		t.Fatalf("stale expectedUpdatedAt PATCH expected 409, got %d enabled=%v", rec.Code, store.rows[0].Enabled)
	}

	// Patch updates priority/enabled.
	patchBytes, _ := json.Marshal(map[string]any{"label": "primary-renamed", "priority": 20, "enabled": false, "resetFailures": true, "expectedUpdatedAt": store.rows[0].UpdatedAt})
	patchBody := string(patchBytes)
	req = httptest.NewRequest(http.MethodPatch, "/admin/providers/gemini/credentials/11111111-1111-1111-1111-111111111111", strings.NewReader(patchBody))
	req.Header.Set("Authorization", "Bearer admin")
	req.Header.Set("X-CSRF-Token", "csrf-ok")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"label":"primary-renamed"`) {
		t.Fatalf("admin PATCH failed: %d %s", rec.Code, rec.Body.String())
	}

	// Delete removes entry.
	req = httptest.NewRequest(http.MethodDelete, "/admin/providers/gemini/credentials/11111111-1111-1111-1111-111111111111", nil)
	req.Header.Set("Authorization", "Bearer admin")
	req.Header.Set("X-CSRF-Token", "csrf-ok")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || len(store.rows) != 0 {
		t.Fatalf("admin DELETE failed: %d len=%d", rec.Code, len(store.rows))
	}
}
