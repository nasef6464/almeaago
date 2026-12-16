package application

import (
	"context"
	"testing"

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
