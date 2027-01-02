package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type repoStub struct {
	generationRecords    map[string]ai.GenerationRecord
	settings             []ai.ProviderSetting
	cache                map[string]ai.CacheEntry
	interactions         []ai.Interaction
	successes            []ai.Provider
	successContextErrors []error
	failures             []failureRecord
	failureContextErrors []error
	updateWrite          ai.ProviderSettingWrite
	updateProvider       ai.Provider
	minuteCount          int
	dailyGlobal          ai.DailyUsage
	dailyUsers           map[string]ai.DailyUsage
	usageSummary         ai.UsageSummary
	insertErr            error
	budgetMu             sync.Mutex
	budgetSeq            int
	cachePutErr          error
}

type failureRecord struct {
	provider  ai.Provider
	openUntil *time.Time
	category  string
}

func (r *repoStub) ReserveProviderBudget(_ context.Context, req ai.ProviderBudgetReservation) (string, error) {
	r.budgetMu.Lock()
	defer r.budgetMu.Unlock()
	if r.insertErr != nil {
		return "", r.insertErr
	}
	if req.GlobalLimit <= 0 || r.dailyGlobal.RequestCount >= req.GlobalLimit || (req.UserID != "" && (req.UserLimit <= 0 || r.dailyUsers[req.UserID].RequestCount >= req.UserLimit)) {
		return "", ai.ErrProviderBudget
	}
	r.budgetSeq++
	id := fmt.Sprint(r.budgetSeq)
	r.dailyGlobal.RequestCount++
	if r.dailyUsers == nil {
		r.dailyUsers = map[string]ai.DailyUsage{}
	}
	if req.UserID != "" {
		v := r.dailyUsers[req.UserID]
		v.RequestCount++
		r.dailyUsers[req.UserID] = v
	}
	r.interactions = append(r.interactions, ai.Interaction{ID: id, UserID: req.UserID, Capability: string(req.Capability), QuestionID: req.QuestionID, QuestionVersion: req.QuestionVersion, ReviewCardID: req.ReviewCardID, Status: "pending", Metadata: map[string]any{"manualTest": req.Capability == ai.BudgetProviderHealth}})
	return id, nil
}
func (r *repoStub) FinishProviderBudget(_ context.Context, req ai.ProviderBudgetFinish) error {
	r.budgetMu.Lock()
	defer r.budgetMu.Unlock()
	for i := range r.interactions {
		v := &r.interactions[i]
		if v.ID != req.InteractionID || v.Capability != string(req.Capability) || v.Status != "pending" {
			continue
		}
		v.Status = req.Status
		v.Provider = req.Provider
		v.Model = req.Model
		v.ErrorCategory = req.ErrorCategory
		if !req.Dispatched {
			v.ErrorCategory = "provider_not_dispatched"
		} else if req.Status != ai.InteractionSuccess && v.ErrorCategory == "" {
			v.ErrorCategory = "provider_chain_failed"
		}
		v.UsedFallback = req.Status == ai.InteractionFallback
		v.Metadata["billable"] = req.Dispatched
		if req.Dispatched && req.Status == ai.InteractionError {
			r.dailyGlobal.ErrorCount++
			if v.UserID != "" {
				usage := r.dailyUsers[v.UserID]
				usage.ErrorCount++
				r.dailyUsers[v.UserID] = usage
			}
		}
		v.TotalTokens = req.Usage.TotalTokens
		v.InputTokens = req.Usage.InputTokens
		v.OutputTokens = req.Usage.OutputTokens
		if !req.Dispatched {
			r.dailyGlobal.RequestCount--
			if v.UserID != "" {
				usage := r.dailyUsers[v.UserID]
				usage.RequestCount--
				r.dailyUsers[v.UserID] = usage
			}
		}
		return nil
	}
	return ai.ErrConflict
}

func (r *repoStub) ListProviderSettings(context.Context) ([]ai.ProviderSetting, error) {
	return append([]ai.ProviderSetting(nil), r.settings...), nil
}
func (r *repoStub) ProviderSetting(_ context.Context, provider ai.Provider) (ai.ProviderSetting, error) {
	for _, row := range r.settings {
		if row.Provider == provider {
			return row, nil
		}
	}
	return ai.ProviderSetting{}, ai.ErrNotFound
}
func (r *repoStub) UpdateProviderSetting(_ context.Context, _ string, provider ai.Provider, write ai.ProviderSettingWrite) (ai.ProviderSetting, error) {
	r.updateProvider, r.updateWrite = provider, write
	return ai.ProviderSetting{
		Provider: provider, Enabled: write.Enabled, Model: write.Model, BaseURL: write.BaseURL,
		Priority: write.Priority, MaxOutputTokens: write.MaxOutputTokens, Revision: write.ExpectedRevision + 1,
	}, nil
}
func (r *repoStub) RecordProviderSuccess(ctx context.Context, provider ai.Provider, _ time.Time) error {
	r.successes = append(r.successes, provider)
	r.successContextErrors = append(r.successContextErrors, ctx.Err())
	return nil
}
func (r *repoStub) RecordProviderFailure(ctx context.Context, provider ai.Provider, category string, openUntil *time.Time, _ time.Time) error {
	r.failures = append(r.failures, failureRecord{provider: provider, openUntil: openUntil, category: category})
	r.failureContextErrors = append(r.failureContextErrors, ctx.Err())
	return nil
}
func (r *repoStub) CacheEntry(_ context.Context, key string, now time.Time) (ai.CacheEntry, error) {
	if r.cache == nil {
		return ai.CacheEntry{}, ai.ErrNotFound
	}
	row, ok := r.cache[key]
	if !ok || !row.ExpiresAt.After(now) {
		return ai.CacheEntry{}, ai.ErrNotFound
	}
	return row, nil
}
func (r *repoStub) PutCacheEntry(_ context.Context, row ai.CacheEntry) error {
	if r.cachePutErr != nil {
		return r.cachePutErr
	}
	if r.cache == nil {
		r.cache = map[string]ai.CacheEntry{}
	}
	r.cache[row.CacheKey] = row
	return nil
}
func (r *repoStub) InsertInteraction(_ context.Context, row ai.Interaction) error {
	if r.insertErr != nil {
		return r.insertErr
	}
	r.interactions = append(r.interactions, row)
	return nil
}
func (r *repoStub) ListInteractions(_ context.Context, page, limit int) (ai.InteractionPage, error) {
	return ai.InteractionPage{Items: append([]ai.Interaction(nil), r.interactions...), Page: page, Limit: limit}, nil
}
func (r *repoStub) CountQuestionAssistSince(context.Context, string, time.Time) (int, error) {
	return r.minuteCount, nil
}

func (r *repoStub) DailyUsage(_ context.Context, day time.Time, scopeType, scopeID string) (ai.DailyUsage, error) {
	if scopeType == "global" {
		out := r.dailyGlobal
		out.DayKey = day
		out.ScopeType = scopeType
		out.ScopeID = scopeID
		return out, nil
	}
	if scopeType == "user" && r.dailyUsers != nil {
		out := r.dailyUsers[scopeID]
		out.DayKey = day
		out.ScopeType = scopeType
		out.ScopeID = scopeID
		return out, nil
	}
	return ai.DailyUsage{DayKey: day, ScopeType: scopeType, ScopeID: scopeID}, nil
}
func (r *repoStub) UsageSummary(_ context.Context, now time.Time) (ai.UsageSummary, error) {
	out := r.usageSummary
	if out.Today.ScopeType == "" {
		out.Today = r.dailyGlobal
		out.Today.DayKey = now
		out.Today.ScopeType = "global"
		out.Today.ScopeID = "*"
	}
	return out, nil
}
func (r *repoStub) ResetCircuitBreakers(context.Context, string) ([]ai.ProviderSetting, error) {
	return append([]ai.ProviderSetting(nil), r.settings...), nil
}
func (r *repoStub) ListSchoolQuotas(context.Context, int, int) ([]ai.SchoolQuota, error) {
	return []ai.SchoolQuota{}, nil
}
func (r *repoStub) ResetSchoolQuota(_ context.Context, _ string, schoolID string) (ai.SchoolQuota, error) {
	return ai.SchoolQuota{ID: schoolID, Tier: "basic"}, nil
}
func (r *repoStub) UpdateSchoolQuota(_ context.Context, _ string, schoolID string, write ai.SchoolQuotaWrite) (ai.SchoolQuota, error) {
	return ai.SchoolQuota{
		ID: schoolID, Tier: write.Tier, TokenLimit: write.TokenLimit,
		PDFExamLimit: write.PDFExamLimit, VoiceMinutesLimit: write.VoiceMinutesLimit,
		WhiteboardEnabled: write.WhiteboardEnabled,
	}, nil
}

type learningStub struct {
	card        learning.ReviewCard
	lastStudent string
	lastCardID  string
	err         error
}

type resultReviewStub struct {
	detail           assessment.ResultDetail
	err              error
	student, attempt string
}

func (r *resultReviewStub) GetResultDetail(_ context.Context, student, attempt string) (assessment.ResultDetail, error) {
	r.student, r.attempt = student, attempt
	return r.detail, r.err
}

func TestQuestionAssistUsesOwnedResultQuestionVersion(t *testing.T) {
	reader := &resultReviewStub{detail: assessment.ResultDetail{AllowQuestionReview: true, ShowAnswers: true, ShowExplanations: true, Questions: []assessment.ReviewQuestion{{QuestionID: "question-1", QuestionVersion: 3}}}}
	questions := &questionStub{row: reviewQuestion()}
	service := NewService(&repoStub{}, &learningStub{}, questions, &providerStub{}, Config{})
	service.SetResultReviewReader(reader)
	_, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{AttemptID: "attempt-1", ResultID: "attempt-1", QuestionID: "question-1", HelpLevel: ai.HelpHint})
	if err != nil {
		t.Fatal(err)
	}
	if reader.student != "student-1" || reader.attempt != "attempt-1" || len(questions.refs) != 1 || questions.refs[0].Version != 3 {
		t.Fatalf("unscoped result lookup: %+v %+v", reader, questions.refs)
	}
	reader.detail.ShowAnswers = false
	if _, err = service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{AttemptID: "attempt-1", QuestionID: "question-1", HelpLevel: ai.HelpHint}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("hidden answers exposed: %v", err)
	}
	reader.detail.ShowAnswers = true
	if _, err = service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{AttemptID: "attempt-1", QuestionID: "other-question", HelpLevel: ai.HelpHint}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("question outside attempt accepted: %v", err)
	}
	reader.err = assessment.ErrNotFound
	if _, err = service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{AttemptID: "other-attempt", QuestionID: "question-1", HelpLevel: ai.HelpHint}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("other student's attempt accepted: %v", err)
	}
	if _, err = service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{AttemptID: "attempt-1", ResultID: "different", QuestionID: "question-1", HelpLevel: ai.HelpHint}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("conflicting result identifiers accepted: %v", err)
	}
}

func TestQuestionAssistDirectIDCannotReadTrustedQuestionOrOldCache(t *testing.T) {
	now := time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC)
	legacyRaw := strings.Join([]string{"student-1", "direct-question-1", "question-1", "1", string(ai.HelpSteps), "", PromptVersionQuestionTutor}, "|")
	legacyDigest := sha256.Sum256([]byte(legacyRaw))
	legacyKey := hex.EncodeToString(legacyDigest[:])
	repo := &repoStub{
		settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "test-model", Priority: 10, MaxOutputTokens: 800}},
		cache:    map[string]ai.CacheEntry{legacyKey: {ResponseText: "OLD_TRUSTED_SECRET", ExpiresAt: now.Add(time.Hour)}},
	}
	trusted := reviewQuestion()
	trusted.Version = 1
	trusted.Hint, trusted.SolvingStrategy, trusted.Explanation = "TRUSTED_SECRET", "TRUSTED_SECRET", "TRUSTED_SECRET"
	questions := &questionStub{row: trusted}
	provider := &providerStub{configured: map[ai.Provider]bool{ai.ProviderGemini: true}, results: map[ai.Provider]ai.ProviderCallResult{ai.ProviderGemini: {Text: "رد عام", Model: "test-model"}}, errors: map[ai.Provider]error{}}
	service := NewService(repo, nil, questions, provider, Config{})
	service.now = func() time.Time { return now }
	for _, text := range []string{"", "FREE_FORM_SENTINEL"} {
		out, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{QuestionID: "question-1", QuestionText: text, HelpLevel: ai.HelpSteps})
		if err != nil {
			t.Fatal(err)
		}
		if out.CacheHit || strings.Contains(out.Text, "TRUSTED_SECRET") {
			t.Fatalf("direct request leaked old cache: %+v", out)
		}
	}
	if len(questions.refs) != 0 {
		t.Fatalf("bare ID read trusted material: %+v", questions.refs)
	}
	if len(provider.prompts) != 2 || !strings.Contains(provider.prompts[1], "FREE_FORM_SENTINEL") {
		t.Fatalf("free-form prompt missing: %+v", provider.prompts)
	}
	for _, prompt := range provider.prompts {
		if strings.Contains(prompt, "TRUSTED_SECRET") {
			t.Fatal("bare ID leaked trusted explanation to provider")
		}
	}
}

func TestQuestionAssistCacheKeyLiteralsStayStable(t *testing.T) {
	card := reviewCard()
	canonical := buildCacheKey("student-1", card, ai.QuestionAssistInput{HelpLevel: ai.HelpSteps})
	wantCanonical := cacheKeyDigest(
		"canonical-q-v3", "question-1", "3", string(ai.HelpSteps), "", PromptVersionQuestionTutor,
	)
	if canonical != wantCanonical {
		t.Fatalf("canonical cache key drifted: got %s want %s", canonical, wantCanonical)
	}

	direct := learning.ReviewCard{ID: "direct-question-1", QuestionID: "question-1", QuestionVersion: 1}
	untrusted := buildCacheKey("student-1", direct, ai.QuestionAssistInput{HelpLevel: ai.HelpSteps, QuestionText: "  free   text "})
	wantUntrusted := cacheKeyDigest(
		"student-1", "direct-question-1", "question-1", "1", string(ai.HelpSteps), "",
		PromptVersionQuestionTutor, "untrusted-text-v2", "free text",
	)
	if untrusted != wantUntrusted {
		t.Fatalf("untrusted cache key drifted: got %s want %s", untrusted, wantUntrusted)
	}
}

func cacheKeyDigest(parts ...string) string {
	sum := sha256.Sum256([]byte(strings.Join(parts, "|")))
	return hex.EncodeToString(sum[:])
}

func TestQuestionAssistDirectFallbackKeepsDefaultQuestionText(t *testing.T) {
	service := NewService(&repoStub{}, nil, nil, nil, Config{})
	target, err := service.resolveQuestionAssistTarget(context.Background(), student(), ai.QuestionAssistInput{
		QuestionID: "question-1", HelpLevel: ai.HelpSteps,
	})
	if err != nil {
		t.Fatal(err)
	}
	if target.card.ID != "direct-question-1" || target.card.QuestionID != "question-1" || target.card.QuestionVersion != 1 {
		t.Fatalf("unexpected direct card: %+v", target.card)
	}
	if target.question.ID != "question-1" || target.question.Version != 1 {
		t.Fatalf("unexpected direct question: %+v", target.question)
	}
	if target.question.TextContent != "سؤال اختباري في المنهج التعليمي" {
		t.Fatalf("default question text changed: %q", target.question.TextContent)
	}
}

func (l *learningStub) GetReviewCard(_ context.Context, student, cardID string) (learning.ReviewCard, error) {
	l.lastStudent, l.lastCardID = student, cardID
	if l.err != nil {
		return learning.ReviewCard{}, l.err
	}
	return l.card, nil
}

type questionStub struct {
	row  question.ReviewProjection
	refs []question.ReviewRef
	err  error
}

func (q *questionStub) ReviewBatch(_ context.Context, refs []question.ReviewRef) ([]question.ReviewProjection, error) {
	q.refs = append([]question.ReviewRef(nil), refs...)
	if q.err != nil {
		return nil, q.err
	}
	return []question.ReviewProjection{q.row}, nil
}

type operationsStub struct {
	readiness operations.Readiness
	err       error
}

func (o *operationsStub) Readiness(context.Context, identity.User) (operations.Readiness, error) {
	return o.readiness, o.err
}

type providerStub struct {
	configured map[ai.Provider]bool
	results    map[ai.Provider]ai.ProviderCallResult
	errors     map[ai.Provider]error
	delays     map[ai.Provider]time.Duration
	calls      []ai.Provider
	prompts    []string
	maxTokens  []int
	mu         sync.Mutex
}

func (p *providerStub) SecretConfigured(provider ai.Provider) bool {
	return p.configured[provider]
}
func (p *providerStub) Call(ctx context.Context, setting ai.ProviderSetting, prompt string) (ai.ProviderCallResult, error) {
	p.mu.Lock()
	p.calls = append(p.calls, setting.Provider)
	p.prompts = append(p.prompts, prompt)
	p.maxTokens = append(p.maxTokens, setting.MaxOutputTokens)
	delay := p.delays[setting.Provider]
	err := p.errors[setting.Provider]
	result := p.results[setting.Provider]
	p.mu.Unlock()
	if delay > 0 {
		timer := time.NewTimer(delay)
		defer timer.Stop()
		select {
		case <-ctx.Done():
			return ai.ProviderCallResult{}, ctx.Err()
		case <-timer.C:
		}
	}
	if err != nil {
		return ai.ProviderCallResult{}, err
	}
	return result, nil
}

func (p *providerStub) CallMultimodal(ctx context.Context, setting ai.ProviderSetting, prompt string, media *ai.ChatImageData, jsonResponse bool) (ai.ProviderCallResult, error) {
	return p.Call(ctx, setting, prompt)
}

func student() identity.User {
	return identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
}
func admin() identity.User {
	return identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
}
func reviewCard() learning.ReviewCard {
	return learning.ReviewCard{
		ID: "card-1", QuestionID: "question-1", QuestionVersion: 3,
		PathID: "path-1", SubjectID: "subject-1", HasMistake: true,
	}
}
func reviewQuestion() question.ReviewProjection {
	answer := 1
	return question.ReviewProjection{
		ID: "question-1", Version: 3, QuestionType: question.QuestionMCQ,
		TextContent:        "ما ناتج 2 + 2؟",
		CorrectOptionIndex: &answer,
		Hint:               "اجمع العددين.", SolvingStrategy: "استخدم الجمع المباشر.",
		Explanation: "اجمع 2 مع 2.",
		Options:     []question.Option{{Index: 0, Text: "3"}, {Index: 1, Text: "4"}},
	}
}

func TestQuestionAssistUsesOwnedReviewCardAndProviderWithoutAnswerKey(t *testing.T) {
	repo := &repoStub{settings: []ai.ProviderSetting{{
		Provider: ai.ProviderGemini, Enabled: true, Model: "test-model", Priority: 10, MaxOutputTokens: 800,
	}}}
	learningReader := &learningStub{card: reviewCard()}
	questionReader := &questionStub{row: reviewQuestion()}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderGemini: true},
		results: map[ai.Provider]ai.ProviderCallResult{
			ai.ProviderGemini: {Text: "فكر في عملية الجمع أولًا.", Model: "test-model", Usage: ai.ProviderUsage{TotalTokens: 12}},
		},
		errors: map[ai.Provider]error{},
	}
	service := NewService(repo, learningReader, questionReader, providers, Config{})
	service.now = func() time.Time { return time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC) }

	out, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{
		ReviewCardID: "card-1", HelpLevel: ai.HelpHint,
	})
	if err != nil {
		t.Fatal(err)
	}
	if learningReader.lastStudent != "student-1" || learningReader.lastCardID != "card-1" {
		t.Fatalf("review ownership not scoped: student=%q card=%q", learningReader.lastStudent, learningReader.lastCardID)
	}
	if len(questionReader.refs) != 1 || questionReader.refs[0].QuestionID != "question-1" || questionReader.refs[0].Version != 3 {
		t.Fatalf("question version was not pinned: %#v", questionReader.refs)
	}
	if out.Provider != ai.ProviderGemini || out.UsedFallback || out.CacheHit {
		t.Fatalf("unexpected result %#v", out)
	}
	if len(providers.prompts) != 1 {
		t.Fatalf("expected one provider call, got %d", len(providers.prompts))
	}
	if len(providers.maxTokens) != 1 || providers.maxTokens[0] != 450 {
		t.Fatalf("question assistant output cap not enforced: %#v", providers.maxTokens)
	}
	if strings.Contains(providers.prompts[0], "CorrectOptionIndex") || strings.Contains(providers.prompts[0], "الإجابة الصحيحة: 2") {
		t.Fatalf("prompt leaked answer-key metadata: %s", providers.prompts[0])
	}
	if len(repo.interactions) != 1 || repo.interactions[0].Provider != ai.ProviderGemini {
		t.Fatalf("interaction not recorded: %#v", repo.interactions)
	}
}

func TestQuestionAssistFallsBackAndCachesWhenProvidersUnavailable(t *testing.T) {
	repo := &repoStub{settings: []ai.ProviderSetting{{
		Provider: ai.ProviderGemini, Enabled: true, Model: "m", Priority: 10, MaxOutputTokens: 400,
	}}}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderGemini: false},
		results:    map[ai.Provider]ai.ProviderCallResult{},
		errors:     map[ai.Provider]error{},
	}
	service := NewService(repo, &learningStub{card: reviewCard()}, &questionStub{row: reviewQuestion()}, providers, Config{CacheTTL: 30 * time.Minute})
	service.now = func() time.Time { return time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC) }

	first, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{
		ReviewCardID: "card-1", HelpLevel: ai.HelpHint,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !first.UsedFallback || first.Provider != ai.ProviderNone || first.Text != "اجمع العددين." {
		t.Fatalf("unexpected fallback %#v", first)
	}
	second, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{
		ReviewCardID: "card-1", HelpLevel: ai.HelpHint,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !second.CacheHit || second.Provider != ai.ProviderNone {
		t.Fatalf("fallback cache not reused %#v", second)
	}
	if len(providers.calls) != 0 {
		t.Fatalf("unconfigured provider was called: %#v", providers.calls)
	}
}

func TestQuestionAssistRejectsForeignReviewCardBeforeProvider(t *testing.T) {
	providers := &providerStub{configured: map[ai.Provider]bool{}, results: map[ai.Provider]ai.ProviderCallResult{}, errors: map[ai.Provider]error{}}
	service := NewService(&repoStub{}, &learningStub{err: learning.ErrNotFound}, &questionStub{}, providers, Config{})

	_, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{
		ReviewCardID: "foreign-card", HelpLevel: ai.HelpHint,
	})
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected not found, got %v", err)
	}
	if len(providers.calls) != 0 {
		t.Fatal("provider called for unauthorized review card")
	}
}

func TestCircuitOpensOnThirdConsecutiveFailureAndFallsBack(t *testing.T) {
	repo := &repoStub{settings: []ai.ProviderSetting{{
		Provider: ai.ProviderOpenAI, Enabled: true, Model: "m", Priority: 10, MaxOutputTokens: 400,
		Health: ai.ProviderHealth{ConsecutiveFailures: 2},
	}}}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderOpenAI: true},
		results:    map[ai.Provider]ai.ProviderCallResult{},
		errors:     map[ai.Provider]error{ai.ProviderOpenAI: errors.New("provider_http_429")},
	}
	service := NewService(repo, &learningStub{card: reviewCard()}, &questionStub{row: reviewQuestion()}, providers, Config{CircuitOpenFor: 2 * time.Minute})
	now := time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC)
	service.now = func() time.Time { return now }

	out, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{
		ReviewCardID: "card-1", HelpLevel: ai.HelpSteps,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !out.UsedFallback || len(repo.failures) != 1 || repo.failures[0].openUntil == nil {
		t.Fatalf("circuit did not open on third failure: out=%#v failures=%#v", out, repo.failures)
	}
	if !repo.failures[0].openUntil.Equal(now.Add(2 * time.Minute)) {
		t.Fatalf("unexpected circuit deadline %v", repo.failures[0].openUntil)
	}
}

func TestAdminProviderUpdateGuardsRoleAndBaseURL(t *testing.T) {
	repo := &repoStub{}
	service := NewService(repo, &learningStub{}, &questionStub{}, &providerStub{configured: map[ai.Provider]bool{}}, Config{})
	write := ai.ProviderSettingWrite{
		Enabled: true, Model: "gpt-4.1-mini", BaseURL: "https://evil.example/v1",
		Priority: 50, MaxOutputTokens: 800, ExpectedRevision: 1,
	}
	if _, err := service.UpdateProvider(context.Background(), admin(), ai.ProviderOpenAI, write); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected URL validation, got %v", err)
	}
	write.BaseURL = "https://api.openai.com/v1"
	if _, err := service.UpdateProvider(context.Background(), identity.User{ID: "teacher", Roles: []identity.Role{identity.RoleTeacher}}, ai.ProviderOpenAI, write); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected admin guard, got %v", err)
	}
	out, err := service.UpdateProvider(context.Background(), admin(), ai.ProviderOpenAI, write)
	if err != nil {
		t.Fatal(err)
	}
	if out.Revision != 2 || repo.updateProvider != ai.ProviderOpenAI {
		t.Fatalf("unexpected update %#v", out)
	}
}

func TestQuestionAssistServesCacheBeforeMinuteLimit(t *testing.T) {
	repo := &repoStub{minuteCount: 8, cache: map[string]ai.CacheEntry{}}
	card := reviewCard()
	input := ai.QuestionAssistInput{ReviewCardID: card.ID, HelpLevel: ai.HelpHint}
	key := buildCacheKey("student-1", card, input)
	now := time.Date(2026, 9, 27, 8, 0, 0, 0, time.UTC)
	repo.cache[key] = ai.CacheEntry{
		CacheKey: key, UserID: "student-1", ReviewCardID: card.ID,
		QuestionID: card.QuestionID, QuestionVersion: card.QuestionVersion,
		HelpLevel: ai.HelpHint, PromptVersion: PromptVersionQuestionTutor,
		ResponseText: "cached help", Provider: ai.ProviderGemini, Model: "m",
		ExpiresAt: now.Add(10 * time.Minute),
	}
	providers := &providerStub{configured: map[ai.Provider]bool{}, results: map[ai.Provider]ai.ProviderCallResult{}, errors: map[ai.Provider]error{}}
	service := NewService(repo, &learningStub{card: card}, &questionStub{row: reviewQuestion()}, providers, Config{PerMinuteLimit: 8})
	service.now = func() time.Time { return now }

	out, err := service.QuestionAssist(context.Background(), student(), input)
	if err != nil {
		t.Fatal(err)
	}
	if !out.CacheHit || out.Text != "cached help" {
		t.Fatalf("cache should bypass minute provider budget: %#v", out)
	}
}

func TestQuestionAssistMinuteLimitUsesTrustedFallbackWithoutProvider(t *testing.T) {
	repo := &repoStub{minuteCount: 8}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderGemini: true},
		results:    map[ai.Provider]ai.ProviderCallResult{ai.ProviderGemini: {Text: "provider"}},
		errors:     map[ai.Provider]error{},
	}
	service := NewService(repo, &learningStub{card: reviewCard()}, &questionStub{row: reviewQuestion()}, providers, Config{PerMinuteLimit: 8})

	out, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{
		ReviewCardID: "card-1", HelpLevel: ai.HelpHint,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !out.UsedFallback || !strings.Contains(out.Text, "حد المحاولات") || len(providers.calls) != 0 {
		t.Fatalf("minute policy did not fail to trusted fallback: out=%#v calls=%#v", out, providers.calls)
	}
}

func TestQuestionAssistDailyBudgetFailsToTrustedFallbackBeforeProvider(t *testing.T) {
	repo := &repoStub{dailyGlobal: ai.DailyUsage{RequestCount: 2}}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderGemini: true},
		results:    map[ai.Provider]ai.ProviderCallResult{ai.ProviderGemini: {Text: "provider"}},
		errors:     map[ai.Provider]error{},
	}
	service := NewService(repo, &learningStub{card: reviewCard()}, &questionStub{row: reviewQuestion()}, providers, Config{
		GlobalDailyLimit: 2,
		UserDailyLimit:   10,
	})
	out, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{
		ReviewCardID: "card-1", HelpLevel: ai.HelpHint,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !out.UsedFallback || !strings.Contains(out.Text, "حد الاستخدام اليومي") || len(providers.calls) != 0 {
		t.Fatalf("daily budget did not stop provider: out=%#v calls=%#v", out, providers.calls)
	}
	if len(repo.interactions) != 1 || repo.interactions[0].Metadata["billable"] != false {
		t.Fatalf("budget fallback should be non-billable: %#v", repo.interactions)
	}
}

func TestAdminReadinessReportsExplicitRuntimeTruthAndExternalProofBoundary(t *testing.T) {
	repo := &repoStub{
		settings: []ai.ProviderSetting{
			{Provider: ai.ProviderGemini, Enabled: true},
			{Provider: ai.ProviderOllama, Enabled: true},
		},
		dailyGlobal:  ai.DailyUsage{RequestCount: 12},
		usageSummary: ai.UsageSummary{Fallback24h: 2, Error24h: 1},
	}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderGemini: true, ai.ProviderOllama: false},
		results:    map[ai.Provider]ai.ProviderCallResult{},
		errors:     map[ai.Provider]error{},
	}
	service := NewService(repo, &learningStub{}, &questionStub{}, providers, Config{GlobalDailyLimit: 100, UserDailyLimit: 20})
	out, err := service.AdminReadiness(context.Background(), admin())
	if err != nil {
		t.Fatal(err)
	}
	if out.EnabledProviders != 2 || out.ConfiguredProviders != 1 || out.TodayRequests != 12 {
		t.Fatalf("unexpected readiness %#v", out)
	}
	if out.Status != "degraded" || len(out.Notes) == 0 {
		t.Fatalf("expected degraded/external-proof notes %#v", out)
	}
}

func TestAdminCopilotUsesBoundedOperationsFactsAndIsReadOnlyFallbackSafe(t *testing.T) {
	repo := &repoStub{
		settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m", Priority: 10, MaxOutputTokens: 300}},
	}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderGemini: true},
		results: map[ai.Provider]ai.ProviderCallResult{ai.ProviderGemini: {
			Text: "راجع فشل الإشعارات أولًا ولا تعتبر backup مثبتًا.", Model: "m",
			Usage: ai.ProviderUsage{InputTokens: 12, OutputTokens: 8, TotalTokens: 20},
		}},
		errors: map[ai.Provider]error{},
	}
	ops := &operationsStub{readiness: operations.Readiness{
		Status:             "ready_with_notes",
		Dependencies:       operations.DependencyHealth{Postgres: true, Redis: true},
		Counts:             operations.OperationalCounts{NotificationFailed: 3, AuditFailed24h: 1, LiveClassrooms: 2},
		BackupRestoreProof: "external_proof_required",
		Integrations:       []operations.IntegrationCheck{{ID: "ai_remote", Configured: true}},
	}}
	service := NewServiceWithOperations(repo, &learningStub{}, &questionStub{}, providers, ops, Config{})
	out, err := service.AdminCopilot(context.Background(), admin(), ai.AdminCopilotInput{Message: "ما الذي يحتاج انتباهي؟"})
	if err != nil {
		t.Fatal(err)
	}
	if out.UsedFallback || out.Provider != ai.ProviderGemini {
		t.Fatalf("expected provider-backed diagnostic %#v", out)
	}
	if len(providers.prompts) != 1 || !strings.Contains(providers.prompts[0], "external_proof_required") || !strings.Contains(providers.prompts[0], "notificationFailed=3") {
		t.Fatalf("copilot did not receive bounded operational facts: %#v", providers.prompts)
	}
	if len(repo.interactions) != 1 || repo.interactions[0].Capability != CapabilityAdminCopilot {
		t.Fatalf("copilot interaction not recorded: %#v", repo.interactions)
	}
}

// The trusted source text remains available to the provider but must not be
// copied verbatim to the learner's board when the question is an image.
func TestQuestionAssistStoryboardDoesNotDisplayImageQuestionContext(t *testing.T) {
	const secret = "INTERNAL_IMAGE_CONTEXT_ONLY"
	for _, tc := range []struct {
		name       string
		imageAsset string
		embedded   bool
	}{
		{name: "embedded", imageAsset: "asset-1", embedded: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			q := reviewQuestion()
			q.TextContent = secret
			q.ImageAssetID = tc.imageAsset
			q.OptionsEmbeddedInImage = tc.embedded
			repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "test-model", Priority: 10, MaxOutputTokens: 800}}}
			provider := &providerStub{configured: map[ai.Provider]bool{ai.ProviderGemini: true}, results: map[ai.Provider]ai.ProviderCallResult{ai.ProviderGemini: {Text: "شرح آمن", Model: "test-model"}}, errors: map[ai.Provider]error{}}
			service := NewService(repo, &learningStub{card: reviewCard()}, &questionStub{row: q}, provider, Config{})
			out, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{ReviewCardID: "card-1", HelpLevel: ai.HelpHint, BoardMode: "storyboard_v1"})
			if err != nil {
				t.Fatal(err)
			}
			if len(provider.prompts) != 1 || !strings.Contains(provider.prompts[0], secret) {
				t.Fatalf("provider lost trusted context: %v", provider.prompts)
			}
			if out.Storyboard == nil {
				t.Fatal("missing board")
			}
			for _, scene := range out.Storyboard.Scenes {
				if strings.Contains(scene.Narration, secret) {
					t.Fatal("context leaked in narration")
				}
				for _, action := range scene.Actions {
					if strings.Contains(action.Content, secret) {
						t.Fatal("context leaked on board")
					}
				}
			}
		})
	}
}

func TestStoryboardTextQuestionStillDisplaysQuestion(t *testing.T) {
	q := reviewQuestion()
	board := buildFallbackStoryboard(q, ai.QuestionAssistInput{})
	if !strings.Contains(board.Scenes[0].Actions[0].Content, q.TextContent) {
		t.Fatal("text question disappeared from board")
	}
	// Written questions may carry a figure asset while optionsEmbeddedInImage
	// is false; the written text must remain visible on the storyboard.
	q.ImageAssetID = "figure-asset-1"
	q.OptionsEmbeddedInImage = false
	if storyboardQuestionHasImage(q) {
		t.Fatal("written question with a figure was misclassified as an image-only question")
	}
	board = buildFallbackStoryboard(q, ai.QuestionAssistInput{})
	if !strings.Contains(board.Scenes[0].Actions[0].Content, q.TextContent) {
		t.Fatal("written question with a figure disappeared from board")
	}
	for _, text := range []string{"image: https://example.invalid/q", "https://example.invalid/q.png", `<img src="https://example.invalid/q">`, "![q](https://example.invalid/q)"} {
		q.TextContent = text
		if !storyboardQuestionHasImage(q) {
			t.Fatalf("legacy image not detected: %q", text)
		}
	}
}

func TestAIAdminCircuitBreakerResetAndSchoolQuotaRBAC(t *testing.T) {
	service := NewService(&repoStub{}, nil, nil, nil, Config{})
	nonAdmin := identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}
	adminUser := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}

	if _, err := service.ResetCircuitBreakers(context.Background(), nonAdmin); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for non-admin reset circuit breakers, got %v", err)
	}
	if _, err := service.AdminSchoolQuotas(context.Background(), nonAdmin, 1, 100); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for non-admin school quotas, got %v", err)
	}
	if _, err := service.ResetSchoolQuota(context.Background(), nonAdmin, "sch-1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for non-admin reset school quota, got %v", err)
	}
	if _, err := service.UpdateSchoolQuota(context.Background(), adminUser, "sch-1", ai.SchoolQuotaWrite{Tier: "invalid"}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input for unknown tier, got %v", err)
	}
	quota, err := service.UpdateSchoolQuota(context.Background(), adminUser, "sch-1", ai.SchoolQuotaWrite{
		Tier: "enterprise", TokenLimit: 500000, PDFExamLimit: 250, VoiceMinutesLimit: 300, WhiteboardEnabled: true,
	})
	if err != nil || quota.Tier != "enterprise" || quota.TokenLimit != 500000 {
		t.Fatalf("unexpected quota update: %+v err=%v", quota, err)
	}
}

func TestQuestionAssistSharesCanonicalCacheAcrossEntitledStudents(t *testing.T) {
	repo := &repoStub{settings: []ai.ProviderSetting{{
		Provider: ai.ProviderGemini, Enabled: true, Model: "gemini-2.5-flash", Priority: 10, MaxOutputTokens: 800,
	}}}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderGemini: true},
		results: map[ai.Provider]ai.ProviderCallResult{
			ai.ProviderGemini: {Text: "شرح موثوق مشترك", Model: "gemini-2.5-flash"},
		},
		errors: map[ai.Provider]error{},
	}
	learningReader := &learningStub{card: reviewCard()}
	service := NewService(repo, learningReader, &questionStub{row: reviewQuestion()}, providers, Config{})

	first, err := service.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{
		ReviewCardID: "card-1",
		HelpLevel:    ai.HelpSteps,
		BoardMode:    "storyboard_v1",
	})
	if err != nil {
		t.Fatalf("first student assist failed: %v", err)
	}
	if first.CacheHit || len(providers.calls) != 1 {
		t.Fatalf("expected initial provider call, got cacheHit=%v calls=%d", first.CacheHit, len(providers.calls))
	}

	studentTwo := identity.User{ID: "student-2", Roles: []identity.Role{identity.RoleStudent}}
	learningReader.card = learning.ReviewCard{ID: "card-2", QuestionID: "question-1", QuestionVersion: 3}
	second, err := service.QuestionAssist(context.Background(), studentTwo, ai.QuestionAssistInput{
		ReviewCardID: "card-2",
		HelpLevel:    ai.HelpSteps,
		BoardMode:    "storyboard_v1",
	})
	if err != nil {
		t.Fatalf("second student assist failed: %v", err)
	}
	if !second.CacheHit || len(providers.calls) != 1 {
		t.Fatalf("expected canonical cache hit with zero extra provider calls, got cacheHit=%v calls=%d", second.CacheHit, len(providers.calls))
	}
}
