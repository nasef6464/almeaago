package application

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type AssessmentGeneratorScope interface {
	HasActiveTrainerScope(context.Context, string) (bool, error)
	CanAuthor(context.Context, string, string, string) (bool, error)
}

func (s *Service) WithAssessmentGeneratorScope(scope AssessmentGeneratorScope) *Service {
	s.assessmentGeneratorScope = scope
	return s
}

// AssessmentGeneratorAccess is specific to this platform authoring tool.
// Ordinary school-teaching assignments do not give platform trainer access.
func (s *Service) AssessmentGeneratorAccess(ctx context.Context, user identity.User) (bool, error) {
	if user.HasRole(identity.RoleAdmin) {
		return true, nil
	}
	if !user.HasRole(identity.RoleTeacher) || s.assessmentGeneratorScope == nil {
		return false, nil
	}
	return s.assessmentGeneratorScope.HasActiveTrainerScope(ctx, user.ID)
}

var generatorTaxonomyUUID = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func (s *Service) GenerateAssessment(
	ctx context.Context,
	user identity.User,
	input ai.GenerateAssessmentInput,
) (ai.GenerateAssessmentResult, error) {
	allowed, err := s.AssessmentGeneratorAccess(ctx, user)
	if err != nil {
		return ai.GenerateAssessmentResult{}, err
	}
	if !allowed {
		return ai.GenerateAssessmentResult{}, ErrForbidden
	}
	if strings.TrimSpace(input.SchoolID) != "" {
		return ai.GenerateAssessmentResult{}, ErrInvalidInput
	}
	if !user.HasRole(identity.RoleAdmin) {
		path, subject := strings.TrimSpace(input.PathID), strings.TrimSpace(input.SubjectID)
		if !generatorTaxonomyUUID.MatchString(path) || !generatorTaxonomyUUID.MatchString(subject) {
			return ai.GenerateAssessmentResult{}, ErrInvalidInput
		}
		inside, err := s.assessmentGeneratorScope.CanAuthor(ctx, user.ID, path, subject)
		if err != nil {
			return ai.GenerateAssessmentResult{}, err
		}
		if !inside {
			return ai.GenerateAssessmentResult{}, ErrForbidden
		}
	}
	if strings.TrimSpace(input.PromptText) == "" && (input.Media == nil || strings.TrimSpace(input.Media.Data) == "") {
		return ai.GenerateAssessmentResult{}, ErrInvalidInput
	}

	started := time.Now()

	systemInstruction := `أنت مساعد تربوي لمسائل القياس والتقويم في منصة المئة، ولست جهة رسمية أو معتمدة من المركز الوطني للقياس.
مهمتك: استخراج الأسئلة من الوثيقة المرفقة (PDF أو صورة أو نص) وتحويلها إلى مصفوفة JSON دقيقة مطابقة لمعايير اختبارات القدرات والتحصيلي ومنافسات نافس.

المعايير الصارمة:
1. استخراج كل سؤال مع 4 خيارات حصرية مرتبة ومحددة.
2. تحديد رقم الإجابة الصحيحة (0 للرمز أ، 1 للرمز ب، 2 للرمز ج، 3 للرمز د).
3. كتابة المعادلات والرموز الرياضية بصيغة KaTeX دقيقة (استخدم $...$ للتضمين و $$...$$ للسطر المنفصل).
4. كتابة شرح تفصيلي لطريقة الحل والخطوات البيداغوجية.
5. تحديد مستوى الصعوبة (easy, medium, hard).
6. تصنيف المهارات المستهدفة بالسؤال.
7. عند الاستخراج التزم بالوثيقة ولا تختلق سؤالًا منها أو مرجعًا. عند طلب تأليف جديد لا تدّعِ مصدرًا غير موجود. لا تخمّن الإجابة؛ ارفض الإخراج غير المؤكد.

صيغة الإخراج المطلوبة:
يجب أن يكون الرد عبارة عن مصفوفة JSON نقية فقط بدون أي مقدمات أو علامات markdown:
[
  {
    "text": "نص السؤال مع معادلات KaTeX إن وجدت",
    "options": ["خيار أ", "خيار ب", "خيار ج", "خيار د"],
    "correctAnswer": 0,
    "explanation": "طريقة الحل النموذجية مع القوانين",
    "difficulty": "medium",
    "skills": ["اسم المهارة"]
  }
]`

	userPrompt := strings.TrimSpace(input.PromptText)
	if strings.TrimSpace(userPrompt) == "" {
		userPrompt = "استخرج جميع الأسئلة الموجودة في هذا الملف بدقة متناهية وفق معايير القدرات والتحصيلي."
	}
	fullPrompt := fmt.Sprintf("%s\n\nتعليمات المعلم:\n%s", systemInstruction, userPrompt)

	store, ok := s.repo.(GenerationRequestStore)
	if !ok {
		return ai.GenerateAssessmentResult{}, ErrUnavailable
	}
	request, err := assessmentGenerationIdentity(user.ID, input, fullPrompt)
	if err != nil {
		return ai.GenerateAssessmentResult{}, err
	}
	now := s.now().UTC()
	prior, err := store.FindGeneration(ctx, request, now)
	if err == nil {
		return replayGeneration(prior, request.Fingerprint)
	}
	if !errors.Is(err, ai.ErrNotFound) {
		return ai.GenerateAssessmentResult{}, err
	}
	if s.providers == nil {
		return ai.GenerateAssessmentResult{}, ErrUnavailable
	}
	settings, err := s.repo.ListProviderSettings(ctx)
	if err != nil {
		return ai.GenerateAssessmentResult{}, err
	}

	var chosenSetting *ai.ProviderSetting
	for _, st := range settings {
		if st.Enabled && s.providerReady(ctx, st.Provider, now) {
			if st.Provider == ai.ProviderGemini {
				candidate := st
				chosenSetting = &candidate
				break
			}
			if chosenSetting == nil {
				candidate := st
				chosenSetting = &candidate
			}
		}
	}
	if chosenSetting == nil {
		return ai.GenerateAssessmentResult{}, ErrUnavailable
	}
	// These local adapters implement text-only Call even when called through
	// CallMultimodal. Never discard an attachment or auto-switch providers.
	if input.Media != nil && (chosenSetting.Provider == ai.ProviderOllama || chosenSetting.Provider == ai.ProviderLMStudio) {
		return ai.GenerateAssessmentResult{}, ErrGenerationAttachment
	}

	acquired, prior, err := store.ReserveGeneration(ctx, ai.GenerationReservation{
		GenerationRequest: request, Provider: chosenSetting.Provider, Model: chosenSetting.Model,
		Day: now, GlobalLimit: s.cfg.GlobalDailyLimit, UserLimit: s.cfg.UserDailyLimit,
		RetentionUntil: now.Add(s.cfg.InteractionTTL),
	})
	if err != nil {
		return ai.GenerateAssessmentResult{}, err
	}
	if !acquired {
		return replayGeneration(prior, request.Fingerprint)
	}
	// A committed reservation is the only dispatch authority. Never retry a
	// reservation after an ambiguous provider error or lost database response.
	callResult, callErr := s.callProviderWithCredentials(ctx, *chosenSetting, fullPrompt, input.Media, true, true)
	latency := int(time.Since(started).Milliseconds())
	finish := ai.GenerationFinish{GenerationRequest: request, Status: "uncertain", Usage: callResult.Usage,
		LatencyMS: latency, ResponseLength: len([]rune(callResult.Text))}
	var result ai.GenerateAssessmentResult
	var resultErr error
	if credentialAttemptsUnavailable(callErr) {
		finish.Status = "not_dispatched"
		resultErr = ErrGenerationBusy
	} else if callErr != nil {
		resultErr = ErrGenerationUncertain
	} else {
		questions, parseErr := parseGeneratedQuestions(callResult.Text)
		if parseErr != nil {
			finish.Status = "invalid_output"
			resultErr = ErrGenerationOutput
		} else {
			result = ai.GenerateAssessmentResult{Questions: questions, Provider: chosenSetting.Provider, Model: chosenSetting.Model, LatencyMS: latency}
			encoded, marshalErr := json.Marshal(result)
			if marshalErr != nil || len(encoded) > 120000 {
				finish.Status = "invalid_output"
				resultErr = ErrGenerationOutput
			} else {
				finish.Status = "completed"
				finish.Result = &result
				finish.ResponseExpires = s.now().UTC().Add(24 * time.Hour)
			}
		}
	}
	// Client cancellation must not discard billable usage or reopen dispatch.
	finalizeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := store.FinishGeneration(finalizeCtx, finish); err != nil {
		return ai.GenerateAssessmentResult{}, ErrGenerationUncertain
	}
	if resultErr != nil {
		return ai.GenerateAssessmentResult{}, resultErr
	}
	return result, nil
}

func parseGeneratedQuestions(raw string) ([]ai.GeneratedQuestion, error) {
	rawText := strings.TrimSpace(raw)
	if strings.HasPrefix(rawText, "```json") {
		rawText = strings.TrimPrefix(rawText, "```json")
		rawText = strings.TrimSuffix(rawText, "```")
	} else if strings.HasPrefix(rawText, "```") {
		rawText = strings.TrimPrefix(rawText, "```")
		rawText = strings.TrimSuffix(rawText, "```")
	}
	type suppliedQuestion struct {
		ai.GeneratedQuestion
		Answer *int `json:"correctAnswer"`
	}
	var questions []suppliedQuestion
	if err := json.Unmarshal([]byte(rawText), &questions); err != nil {
		var wrapped struct {
			Questions []suppliedQuestion `json:"questions"`
		}
		if json.Unmarshal([]byte(rawText), &wrapped) != nil {
			return nil, ErrGenerationOutput
		}
		questions = wrapped.Questions
	}
	if len(questions) == 0 {
		return nil, ErrGenerationOutput
	}
	cleaned := make([]ai.GeneratedQuestion, 0, len(questions))
	for _, item := range questions {
		q := item.GeneratedQuestion
		if strings.TrimSpace(q.Text) == "" || len(q.Options) < 2 || item.Answer == nil || *item.Answer < 0 || *item.Answer >= len(q.Options) {
			return nil, ErrGenerationOutput
		}
		for _, option := range q.Options {
			if strings.TrimSpace(option) == "" {
				return nil, ErrGenerationOutput
			}
		}
		q.CorrectAnswer = *item.Answer
		if q.Difficulty == "" {
			q.Difficulty = "medium"
		}
		cleaned = append(cleaned, q)
	}
	return cleaned, nil
}
