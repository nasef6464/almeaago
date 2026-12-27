package aihttp

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type mockMultimodalHTTPClient struct {
	result ai.ProviderCallResult
}

func (m *mockMultimodalHTTPClient) SecretConfigured(p ai.Provider) bool { return true }
func (m *mockMultimodalHTTPClient) Call(ctx context.Context, s ai.ProviderSetting, prompt string) (ai.ProviderCallResult, error) {
	return m.result, nil
}
func (m *mockMultimodalHTTPClient) CallMultimodal(ctx context.Context, s ai.ProviderSetting, prompt string, media *ai.ChatImageData, jsonResponse bool) (ai.ProviderCallResult, error) {
	return m.result, nil
}

func TestGenerateAssessmentEndpoint_RequiresAuth(t *testing.T) {
	h := New(nil, nil)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/generate-assessment", bytes.NewBufferString("{}"))

	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized && rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 401 or 503, got %d", rec.Code)
	}
}

func TestGenerateAssessmentEndpoint_RejectsStudent(t *testing.T) {
	authStub := staticAuthStub{
		user: identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}},
	}
	repo := dummyAIRepo{}
	svc := aiapp.NewService(repo, nil, nil, &mockMultimodalHTTPClient{}, aiapp.Config{})
	h := New(svc, authStub)

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/generate-assessment", bytes.NewBufferString(`{"promptText":"test"}`))
	req.Header.Set("Authorization", "Bearer valid-token")
	req.Header.Set("X-CSRF-Token", "valid-csrf")

	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for student, got %d", rec.Code)
	}
}

type repoWithGeminiStub struct {
	dummyAIRepo
}

func (r repoWithGeminiStub) ListProviderSettings(context.Context) ([]ai.ProviderSetting, error) {
	return []ai.ProviderSetting{
		{Provider: ai.ProviderGemini, Enabled: true, Model: "gemini-2.5-flash"},
	}, nil
}

func TestGenerateAssessmentEndpoint_TeacherSuccess(t *testing.T) {
	mockJson := `[
		{
			"text": "ما ناتج جمع 15 + 25؟",
			"options": ["30", "35", "40", "45"],
			"correctAnswer": 2,
			"explanation": "15 + 25 = 40",
			"difficulty": "easy",
			"skills": ["العمليات الحسابية"]
		}
	]`
	authStub := staticAuthStub{
		user: identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}},
	}
	client := &mockMultimodalHTTPClient{
		result: ai.ProviderCallResult{
			Text:  mockJson,
			Model: "gemini-2.5-flash",
		},
	}
	repo := repoWithGeminiStub{}
	svc := aiapp.NewService(repo, nil, nil, client, aiapp.Config{}).
		WithAssessmentGeneratorScope(generatorScopeStub{hasScope: true, canAuthor: true})
	h := New(svc, authStub)

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/generate-assessment", bytes.NewBufferString(`{"promptText":"استخرج الأسئلة","pathId":"11111111-1111-4111-8111-111111111111","subjectId":"22222222-2222-4222-8222-222222222222"}`))
	req.Header.Set("Authorization", "Bearer valid-token")
	req.Header.Set("X-CSRF-Token", "valid-csrf")

	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for teacher, got %d (body: %s)", rec.Code, rec.Body.String())
	}
	if got := rec.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Fatalf("generation cache control: %q", got)
	}
}

type generatorScopeStub struct {
	hasScope  bool
	canAuthor bool
}

func (s generatorScopeStub) HasActiveTrainerScope(context.Context, string) (bool, error) {
	return s.hasScope, nil
}
func (s generatorScopeStub) CanAuthor(context.Context, string, string, string) (bool, error) {
	return s.canAuthor, nil
}

func TestGenerateAssessmentEndpoint_RejectsOrdinarySchoolTeacher(t *testing.T) {
	authStub := staticAuthStub{
		user: identity.User{ID: "school-teacher-1", Roles: []identity.Role{identity.RoleTeacher}},
	}
	repo := repoWithGeminiStub{}
	svc := aiapp.NewService(repo, nil, nil, &mockMultimodalHTTPClient{}, aiapp.Config{}).
		WithAssessmentGeneratorScope(generatorScopeStub{hasScope: false})
	h := New(svc, authStub)

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/generate-assessment", bytes.NewBufferString(`{"promptText":"x","pathId":"11111111-1111-4111-8111-111111111111","subjectId":"22222222-2222-4222-8222-222222222222"}`))
	req.Header.Set("Authorization", "Bearer valid-token")
	req.Header.Set("X-CSRF-Token", "valid-csrf")

	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for ordinary school teacher, got %d", rec.Code)
	}
}

func TestGenerateAssessmentEndpoint_RejectsSupervisorAndSchoolAdmin(t *testing.T) {
	for _, role := range []identity.Role{identity.RoleSupervisor, identity.RoleSchoolAdmin} {
		authStub := staticAuthStub{user: identity.User{ID: "staff-1", Roles: []identity.Role{role}}}
		repo := repoWithGeminiStub{}
		svc := aiapp.NewService(repo, nil, nil, &mockMultimodalHTTPClient{}, aiapp.Config{}).
			WithAssessmentGeneratorScope(generatorScopeStub{hasScope: true, canAuthor: true})
		h := New(svc, authStub)

		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/generate-assessment", bytes.NewBufferString(`{"promptText":"x"}`))
		req.Header.Set("Authorization", "Bearer valid-token")
		req.Header.Set("X-CSRF-Token", "valid-csrf")

		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for %s, got %d", role, rec.Code)
		}
	}
}

func TestGenerateAssessmentAccessEndpoint(t *testing.T) {
	repo := repoWithGeminiStub{}

	trainerAuth := staticAuthStub{user: identity.User{ID: "trainer-1", Roles: []identity.Role{identity.RoleTeacher}}}
	trainerSvc := aiapp.NewService(repo, nil, nil, &mockMultimodalHTTPClient{}, aiapp.Config{}).
		WithAssessmentGeneratorScope(generatorScopeStub{hasScope: true, canAuthor: true})
	trainerHandler := New(trainerSvc, trainerAuth)
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/generate-assessment/access", nil)
	req.Header.Set("Authorization", "Bearer valid-token")
	trainerHandler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(`"allowed":true`)) {
		t.Fatalf("expected allowed=true for trainer, got %d %s", rec.Code, rec.Body.String())
	}

	teacherAuth := staticAuthStub{user: identity.User{ID: "school-teacher-1", Roles: []identity.Role{identity.RoleTeacher}}}
	teacherSvc := aiapp.NewService(repo, nil, nil, &mockMultimodalHTTPClient{}, aiapp.Config{}).
		WithAssessmentGeneratorScope(generatorScopeStub{hasScope: false})
	teacherHandler := New(teacherSvc, teacherAuth)
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/generate-assessment/access", nil)
	req.Header.Set("Authorization", "Bearer valid-token")
	teacherHandler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(`"allowed":false`)) {
		t.Fatalf("expected allowed=false for ordinary teacher, got %d %s", rec.Code, rec.Body.String())
	}

	adminAuth := staticAuthStub{user: identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}}
	adminSvc := aiapp.NewService(repo, nil, nil, &mockMultimodalHTTPClient{}, aiapp.Config{})
	adminHandler := New(adminSvc, adminAuth)
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/generate-assessment/access", nil)
	req.Header.Set("Authorization", "Bearer valid-token")
	adminHandler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(`"allowed":true`)) {
		t.Fatalf("expected allowed=true for admin, got %d %s", rec.Code, rec.Body.String())
	}
}

// These HTTP tests isolate transport from the separately tested real ledger.
func (r repoWithGeminiStub) FindGeneration(context.Context, ai.GenerationRequest, time.Time) (ai.GenerationRecord, error) {
	return ai.GenerationRecord{}, ai.ErrNotFound
}
func (r repoWithGeminiStub) ReserveGeneration(context.Context, ai.GenerationReservation) (bool, ai.GenerationRecord, error) {
	return true, ai.GenerationRecord{}, nil
}
func (r repoWithGeminiStub) FinishGeneration(context.Context, ai.GenerationFinish) error { return nil }

func TestGenerationErrorsReturnSafeStatus(t *testing.T) {
	for _, c := range []struct {
		err    error
		status int
	}{
		{aiapp.ErrGenerationBudget, 429}, {aiapp.ErrGenerationPending, 409}, {aiapp.ErrGenerationUncertain, 409}, {aiapp.ErrGenerationOutput, 422}, {aiapp.ErrGenerationAttachment, 422}, {aiapp.ErrGenerationBusy, 503},
	} {
		rec := httptest.NewRecorder()
		writeError(rec, c.err)
		if rec.Code != c.status || rec.Body.Len() == 0 {
			t.Fatalf("generation error %v: %d %s", c.err, rec.Code, rec.Body.String())
		}
	}
}
