package application

import (
	"context"
	"github.com/nasef6464/almeaago/internal/ai/credential"
	"sync/atomic"
	"testing"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type mockMultimodalClient struct {
	result ai.ProviderCallResult
	err    error
}

func (m *mockMultimodalClient) SecretConfigured(p ai.Provider) bool { return true }
func (m *mockMultimodalClient) Call(ctx context.Context, s ai.ProviderSetting, prompt string) (ai.ProviderCallResult, error) {
	return m.result, m.err
}
func (m *mockMultimodalClient) CallMultimodal(ctx context.Context, s ai.ProviderSetting, prompt string, media *ai.ChatImageData, jsonResponse bool) (ai.ProviderCallResult, error) {
	return m.result, m.err
}

func TestGenerateAssessment_ParsesValidJsonQuestions(t *testing.T) {
	mockJson := `[
		{
			"text": "إذا كانت س + ص = 10 و س - ص = 4، فما قيمة س؟",
			"options": ["7", "6", "5", "3"],
			"correctAnswer": 0,
			"explanation": "بجمع المعادلتين: 2س = 14 => س = 7",
			"difficulty": "medium",
			"skills": ["معادلات الدرجة الأولى", "الجبر"]
		}
	]`
	client := &mockMultimodalClient{
		result: ai.ProviderCallResult{
			Text:  mockJson,
			Model: "gemini-2.5-flash",
		},
	}
	repo := &repoStub{
		settings: []ai.ProviderSetting{
			{Provider: ai.ProviderGemini, Enabled: true, Model: "gemini-2.5-flash"},
		},
	}
	svc := NewService(repo, nil, nil, client, Config{}).WithAssessmentGeneratorScope(&trainerScopeStub{hasScope: true, canAuthor: true})

	u := identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}
	res, err := svc.GenerateAssessment(context.Background(), u, ai.GenerateAssessmentInput{
		PromptText: "استخرج الأسئلة من الورقة",
		PathID:     generatorTestPathID,
		SubjectID:  generatorTestSubjectID,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(res.Questions) != 1 {
		t.Fatalf("expected 1 question, got %d", len(res.Questions))
	}
	if res.Questions[0].CorrectAnswer != 0 {
		t.Fatalf("expected correct answer index 0, got %d", res.Questions[0].CorrectAnswer)
	}
	if res.Questions[0].Text != "إذا كانت س + ص = 10 و س - ص = 4، فما قيمة س؟" {
		t.Fatalf("unexpected question text: %s", res.Questions[0].Text)
	}
}

type trainerScopeStub struct {
	hasScope    bool
	scopeErr    error
	canAuthor   bool
	authorErr   error
	authorCalls int
}

func (s *trainerScopeStub) HasActiveTrainerScope(context.Context, string) (bool, error) {
	return s.hasScope, s.scopeErr
}

func (s *trainerScopeStub) CanAuthor(context.Context, string, string, string) (bool, error) {
	s.authorCalls++
	return s.canAuthor, s.authorErr
}

const (
	generatorTestPathID    = "11111111-1111-4111-8111-111111111111"
	generatorTestSubjectID = "22222222-2222-4222-8222-222222222222"
)

func TestGenerateAssessment_DeniesOrdinaryTeacherWithoutTrainerScope(t *testing.T) {
	client := &mockMultimodalClient{result: ai.ProviderCallResult{Text: "[]", Model: "m"}}
	repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m"}}}
	svc := NewService(repo, nil, nil, client, Config{}).WithAssessmentGeneratorScope(&trainerScopeStub{hasScope: false})
	u := identity.User{ID: "school-teacher-1", Roles: []identity.Role{identity.RoleTeacher}}
	if _, err := svc.GenerateAssessment(context.Background(), u, ai.GenerateAssessmentInput{
		PromptText: "استخرج",
		PathID:     generatorTestPathID,
		SubjectID:  generatorTestSubjectID,
	}); err != ErrForbidden {
		t.Fatalf("expected ErrForbidden for ordinary school teacher, got %v", err)
	}
}

func TestGenerateAssessment_DeniesOtherStaffRoles(t *testing.T) {
	client := &mockMultimodalClient{result: ai.ProviderCallResult{Text: "[]", Model: "m"}}
	repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m"}}}
	svc := NewService(repo, nil, nil, client, Config{}).WithAssessmentGeneratorScope(&trainerScopeStub{hasScope: true, canAuthor: true})
	for _, role := range []identity.Role{identity.RoleSupervisor, identity.RoleSchoolAdmin, identity.RoleStudent, identity.RoleParent} {
		u := identity.User{ID: "u-" + string(role), Roles: []identity.Role{role}}
		if _, err := svc.GenerateAssessment(context.Background(), u, ai.GenerateAssessmentInput{PromptText: "x"}); err != ErrForbidden {
			t.Fatalf("expected ErrForbidden for %s, got %v", role, err)
		}
	}
}

func TestGenerateAssessment_TrainerScopeRequiresSelectedPathAndSubject(t *testing.T) {
	client := &mockMultimodalClient{result: ai.ProviderCallResult{Text: "[]", Model: "m"}}
	repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m"}}}
	scope := &trainerScopeStub{hasScope: true, canAuthor: true}
	svc := NewService(repo, nil, nil, client, Config{}).WithAssessmentGeneratorScope(scope)
	u := identity.User{ID: "trainer-1", Roles: []identity.Role{identity.RoleTeacher}}
	if _, err := svc.GenerateAssessment(context.Background(), u, ai.GenerateAssessmentInput{PromptText: "x"}); err != ErrInvalidInput {
		t.Fatalf("expected ErrInvalidInput without path/subject, got %v", err)
	}
	if _, err := svc.GenerateAssessment(context.Background(), u, ai.GenerateAssessmentInput{
		PromptText: "x", PathID: generatorTestPathID, SubjectID: generatorTestSubjectID, SchoolID: "school-1",
	}); err != ErrInvalidInput {
		t.Fatalf("expected ErrInvalidInput with schoolId, got %v", err)
	}
}

func TestGenerateAssessment_TrainerOutOfScopeDenied(t *testing.T) {
	client := &mockMultimodalClient{result: ai.ProviderCallResult{Text: "[]", Model: "m"}}
	repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m"}}}
	svc := NewService(repo, nil, nil, client, Config{}).WithAssessmentGeneratorScope(&trainerScopeStub{hasScope: true, canAuthor: false})
	u := identity.User{ID: "trainer-1", Roles: []identity.Role{identity.RoleTeacher}}
	if _, err := svc.GenerateAssessment(context.Background(), u, ai.GenerateAssessmentInput{
		PromptText: "x", PathID: generatorTestPathID, SubjectID: generatorTestSubjectID,
	}); err != ErrForbidden {
		t.Fatalf("expected ErrForbidden outside trainer scope, got %v", err)
	}
}

func TestGenerateAssessmentRejectsInvalidAnswerInsteadOfGuessing(t *testing.T) {
	for _, raw := range []string{
		`[{"text":"q","options":["1","2","3","4"],"correctAnswer":8}]`,
		`[{"text":"q","options":["1","2","3","4"]}]`,
		`[{"text":"q","options":["1","2","3","4"],"correctAnswer":null}]`,
	} {
		repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m"}}}
		client := &mockMultimodalClient{result: ai.ProviderCallResult{Text: raw, Model: "m"}}
		svc := NewService(repo, nil, nil, client, Config{})
		result, err := svc.GenerateAssessment(context.Background(), identity.User{ID: "admin", Roles: []identity.Role{identity.RoleAdmin}}, ai.GenerateAssessmentInput{PromptText: "generate"})
		if err == nil || len(result.Questions) != 0 {
			t.Fatalf("invented answer from %s: %+v, %v", raw, result, err)
		}
	}
}

type countedGenerator struct {
	mockMultimodalClient
	calls atomic.Int32
}

func (p *countedGenerator) CallMultimodal(ctx context.Context, setting ai.ProviderSetting, prompt string, media *ai.ChatImageData, jsonResponse bool) (ai.ProviderCallResult, error) {
	p.calls.Add(1)
	return p.mockMultimodalClient.CallMultimodal(ctx, setting, prompt, media, jsonResponse)
}
func TestGenerateAssessmentIdenticalRetryDoesNotDispatchAgain(t *testing.T) {
	repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m"}}}
	client := &countedGenerator{mockMultimodalClient: mockMultimodalClient{result: ai.ProviderCallResult{Text: `[{"text":"q","options":["1","2","3","4"],"correctAnswer":0}]`, Model: "m"}}}
	user := identity.User{ID: "admin", Roles: []identity.Role{identity.RoleAdmin}}
	input := ai.GenerateAssessmentInput{PromptText: "same generation"}
	for i := 0; i < 2; i++ {
		svc := NewService(repo, nil, nil, client, Config{})
		out, err := svc.GenerateAssessment(context.Background(), user, input)
		if err != nil || len(out.Questions) != 1 {
			t.Fatalf("retry %d: %+v %v", i, out, err)
		}
	}
	if n := client.calls.Load(); n != 1 {
		t.Fatalf("expected one provider dispatch across service instances, got %d", n)
	}
}

func TestGenerateAssessmentExhaustedBudgetDoesNotDispatch(t *testing.T) {
	repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m"}}, dailyGlobal: ai.DailyUsage{RequestCount: 1}}
	client := &countedGenerator{mockMultimodalClient: mockMultimodalClient{result: ai.ProviderCallResult{Text: `[{"text":"q","options":["1","2","3","4"],"correctAnswer":0}]`, Model: "m"}}}
	svc := NewService(repo, nil, nil, client, Config{GlobalDailyLimit: 1})
	_, err := svc.GenerateAssessment(context.Background(), identity.User{ID: "admin", Roles: []identity.Role{identity.RoleAdmin}}, ai.GenerateAssessmentInput{PromptText: "different generation"})
	if err == nil || client.calls.Load() != 0 {
		t.Fatalf("budget exhausted: dispatches=%d err=%v", client.calls.Load(), err)
	}
}

func (r *repoStub) FindGeneration(_ context.Context, req ai.GenerationRequest, _ time.Time) (ai.GenerationRecord, error) {
	record, ok := r.generationRecords[req.ActorID+":"+req.Key]
	if !ok {
		return record, ai.ErrNotFound
	}
	return record, nil
}
func (r *repoStub) ReserveGeneration(_ context.Context, req ai.GenerationReservation) (bool, ai.GenerationRecord, error) {
	if r.dailyGlobal.RequestCount >= req.GlobalLimit {
		return false, ai.GenerationRecord{}, ai.ErrGenerationBudget
	}
	if r.generationRecords == nil {
		r.generationRecords = make(map[string]ai.GenerationRecord)
	}
	r.dailyGlobal.RequestCount++
	r.generationRecords[req.ActorID+":"+req.Key] = ai.GenerationRecord{Fingerprint: req.Fingerprint, Status: "dispatched"}
	return true, ai.GenerationRecord{}, nil
}
func (r *repoStub) FinishGeneration(_ context.Context, finish ai.GenerationFinish) error {
	r.generationRecords[finish.ActorID+":"+finish.Key] = ai.GenerationRecord{Fingerprint: finish.Fingerprint, Status: finish.Status, Result: finish.Result}
	return nil
}

func TestGenerateAssessmentLocalProviderMustNotDiscardAttachment(t *testing.T) {
	for _, provider := range []ai.Provider{ai.ProviderOllama, ai.ProviderLMStudio} {
		repo := &repoStub{settings: []ai.ProviderSetting{{Provider: provider, Enabled: true, Model: "local"}}}
		p := &countedGenerator{mockMultimodalClient: mockMultimodalClient{result: ai.ProviderCallResult{Text: `[{"text":"q","options":["1","2","3","4"],"correctAnswer":2}]`, Model: "local"}}}
		svc := NewService(repo, nil, nil, p, Config{})
		actor := identity.User{ID: "admin", Roles: []identity.Role{identity.RoleAdmin}}
		_, err := svc.GenerateAssessment(context.Background(), actor, ai.GenerateAssessmentInput{PromptText: "Extract actual PDF", Media: &ai.ChatImageData{Data: "YWJj", MimeType: "application/pdf"}})
		if err != ErrGenerationAttachment || p.calls.Load() != 0 || repo.dailyGlobal.RequestCount != 0 {
			t.Fatalf("%s discarded attachment: calls=%d reservations=%d err=%v", provider, p.calls.Load(), repo.dailyGlobal.RequestCount, err)
		}
		if _, err = svc.GenerateAssessment(context.Background(), actor, ai.GenerateAssessmentInput{PromptText: "Text only"}); err != nil || p.calls.Load() != 1 {
			t.Fatalf("%s text-only regression: %v", provider, err)
		}
	}
}

func TestGenerationFingerprintUsesExactAttachmentBytesAndScope(t *testing.T) {
	input := ai.GenerateAssessmentInput{RequestID: "media", PathID: "P", SubjectID: "S", Media: &ai.ChatImageData{Data: "YWJj", MimeType: "application/pdf"}}
	original, err := assessmentGenerationIdentity("a", input, "prompt")
	if err != nil {
		t.Fatal(err)
	}
	same := input
	same.Media = &ai.ChatImageData{Data: "YWJj\n", MimeType: "application/pdf"}
	retry, err := assessmentGenerationIdentity("a", same, "prompt")
	if err != nil || retry.Fingerprint != original.Fingerprint {
		t.Fatalf("same media bytes: %+v %v", retry, err)
	}
	changed := input
	changed.Media = &ai.ChatImageData{Data: "YWJk", MimeType: "application/pdf"}
	different, err := assessmentGenerationIdentity("a", changed, "prompt")
	if err != nil || different.Fingerprint == original.Fingerprint {
		t.Fatalf("changed media: %+v %v", different, err)
	}
	changed = input
	changed.SubjectID = "other"
	different, err = assessmentGenerationIdentity("a", changed, "prompt")
	if err != nil || different.Fingerprint == original.Fingerprint {
		t.Fatalf("changed scope: %+v %v", different, err)
	}
}

func TestGenerateAssessmentBusyCredentialNeverDispatches(t *testing.T) {
	repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m"}}}
	p := &countedGenerator{mockMultimodalClient: mockMultimodalClient{result: ai.ProviderCallResult{Text: `[{"text":"q","options":["1","2","3","4"],"correctAnswer":2}]`, Model: "m"}}}
	cred := &credStoreStub{rows: []ai.ProviderCredential{{ID: "busy", Provider: ai.ProviderGemini, Enabled: true}}, active: map[string]bool{"busy": true}}
	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	svc := NewService(repo, nil, nil, p, Config{})
	svc.WithProviderCredentials(cred, box)
	actor := identity.User{ID: "admin", Roles: []identity.Role{identity.RoleAdmin}}
	input := ai.GenerateAssessmentInput{RequestID: "busy-intent", PromptText: "busy"}
	for i := 0; i < 2; i++ {
		if _, err = svc.GenerateAssessment(context.Background(), actor, input); err != ErrGenerationBusy {
			t.Fatalf("busy claim classification: %v", err)
		}
	}
	if p.calls.Load() != 0 {
		t.Fatal("busy credential dispatched")
	}
}
