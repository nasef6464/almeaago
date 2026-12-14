package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

var (
	ErrForbidden    = errors.New("ai operation forbidden")
	ErrInvalidInput = errors.New("invalid ai input")
	ErrUnavailable  = errors.New("ai provider unavailable")
	ErrNotFound     = ai.ErrNotFound
	ErrConflict     = ai.ErrConflict
)

const (
	PromptVersionQuestionTutor = "question_tutor.v1"
	PromptVersionAdminCopilot  = "admin_copilot.v1"
	CapabilityQuestionTutor    = "question_tutor"
	CapabilityAdminCopilot     = "admin_copilot"
)

type Repository interface {
	ListProviderSettings(context.Context) ([]ai.ProviderSetting, error)
	ProviderSetting(context.Context, ai.Provider) (ai.ProviderSetting, error)
	UpdateProviderSetting(context.Context, string, ai.Provider, ai.ProviderSettingWrite) (ai.ProviderSetting, error)
	RecordProviderSuccess(context.Context, ai.Provider, time.Time) error
	RecordProviderFailure(context.Context, ai.Provider, string, *time.Time, time.Time) error
	CacheEntry(context.Context, string, time.Time) (ai.CacheEntry, error)
	PutCacheEntry(context.Context, ai.CacheEntry) error
	InsertInteraction(context.Context, ai.Interaction) error
	ReserveChatUsage(context.Context, ai.ChatUsageReservationRequest) (ai.ChatUsageReservation, error)
	SettleChatUsage(context.Context, ai.ChatUsageReservation, ai.ChatUsageSettlement) (ai.ChatUsageReservation, error)
	ListInteractions(context.Context, int, int) (ai.InteractionPage, error)
	CountQuestionAssistSince(context.Context, string, time.Time) (int, error)
	DailyUsage(context.Context, time.Time, string, string) (ai.DailyUsage, error)
	UsageSummary(context.Context, time.Time) (ai.UsageSummary, error)
	ResetCircuitBreakers(context.Context, string) ([]ai.ProviderSetting, error)
	ListSchoolQuotas(context.Context) ([]ai.SchoolQuota, error)
	ResetSchoolQuota(context.Context, string, string) (ai.SchoolQuota, error)
	UpdateSchoolQuota(context.Context, string, string, ai.SchoolQuotaWrite) (ai.SchoolQuota, error)
}

type LearningReader interface {
	GetReviewCard(context.Context, string, string) (learning.ReviewCard, error)
}

type QuestionReader interface {
	ReviewBatch(context.Context, []question.ReviewRef) ([]question.ReviewProjection, error)
}

type ResultReviewReader interface {
	GetResultDetail(context.Context, string, string) (assessment.ResultDetail, error)
}

type OperationsReader interface {
	Readiness(context.Context, identity.User) (operations.Readiness, error)
}

type ProviderClient interface {
	SecretConfigured(ai.Provider) bool
	Call(context.Context, ai.ProviderSetting, string) (ai.ProviderCallResult, error)
	CallMultimodal(context.Context, ai.ProviderSetting, string, *ai.ChatImageData, bool) (ai.ProviderCallResult, error)
}

type Config struct {
	CacheTTL         time.Duration
	InteractionTTL   time.Duration
	CircuitOpenFor   time.Duration
	PerMinuteLimit   int
	MaxOutputTokens  int
	GlobalDailyLimit int
	UserDailyLimit   int
}

type Service struct {
	repo       Repository
	learning   LearningReader
	questions  QuestionReader
	results    ResultReviewReader
	providers  ProviderClient
	operations OperationsReader
	cfg        Config
	now        func() time.Time

	mu      sync.Mutex
	flights map[string]*assistFlight
}

func (s *Service) SetResultReviewReader(reader ResultReviewReader) { s.results = reader }

type assistFlight struct {
	done chan struct{}
	out  ai.QuestionAssistResult
	err  error
}

func NewService(
	repo Repository,
	learningReader LearningReader,
	questionReader QuestionReader,
	providers ProviderClient,
	cfg Config,
) *Service {
	if cfg.CacheTTL <= 0 {
		cfg.CacheTTL = 7 * 24 * time.Hour
	}
	if cfg.InteractionTTL <= 0 {
		cfg.InteractionTTL = 30 * 24 * time.Hour
	}
	if cfg.CircuitOpenFor <= 0 {
		cfg.CircuitOpenFor = time.Minute
	}
	if cfg.PerMinuteLimit <= 0 {
		cfg.PerMinuteLimit = 8
	}
	if cfg.MaxOutputTokens <= 0 {
		cfg.MaxOutputTokens = 450
	}
	if cfg.MaxOutputTokens > 2000 {
		cfg.MaxOutputTokens = 2000
	}
	if cfg.GlobalDailyLimit <= 0 {
		cfg.GlobalDailyLimit = 800
	}
	if cfg.UserDailyLimit <= 0 {
		cfg.UserDailyLimit = 80
	}
	return &Service{
		repo:      repo,
		learning:  learningReader,
		questions: questionReader,
		providers: providers,
		cfg:       cfg,
		now:       time.Now,
		flights:   map[string]*assistFlight{},
	}
}

func NewServiceWithOperations(
	repo Repository,
	learningReader LearningReader,
	questionReader QuestionReader,
	providers ProviderClient,
	operationsReader OperationsReader,
	cfg Config,
) *Service {
	service := NewService(repo, learningReader, questionReader, providers, cfg)
	service.operations = operationsReader
	return service
}

func normalizePage(page, limit int) (int, int, error) {
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		return 0, 0, ErrInvalidInput
	}
	if limit < 1 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}
	return page, limit, nil
}

func (s *Service) AdminProviders(
	ctx context.Context,
	actor identity.User,
) ([]ai.ProviderSetting, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, ErrForbidden
	}
	rows, err := s.repo.ListProviderSettings(ctx)
	if err != nil {
		return nil, err
	}
	for i := range rows {
		rows[i].SecretConfigured = s.providers != nil && s.providers.SecretConfigured(rows[i].Provider)
	}
	return rows, nil
}

func allowedBaseURL(provider ai.Provider, raw string) bool {
	raw = strings.TrimSuffix(strings.TrimSpace(raw), "/")
	if provider == ai.ProviderOllama || provider == ai.ProviderLMStudio {
		return raw == ""
	}
	allowed := map[ai.Provider]string{
		ai.ProviderGemini:     "https://generativelanguage.googleapis.com",
		ai.ProviderOpenRouter: "https://openrouter.ai/api/v1",
		ai.ProviderQwen:       "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
		ai.ProviderDeepSeek:   "https://api.deepseek.com",
		ai.ProviderOpenAI:     "https://api.openai.com/v1",
	}
	expected, ok := allowed[provider]
	return ok && (raw == "" || raw == expected)
}

func (s *Service) UpdateProvider(
	ctx context.Context,
	actor identity.User,
	provider ai.Provider,
	write ai.ProviderSettingWrite,
) (ai.ProviderSetting, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return ai.ProviderSetting{}, ErrForbidden
	}
	write.Model = strings.TrimSpace(write.Model)
	write.BaseURL = strings.TrimSuffix(strings.TrimSpace(write.BaseURL), "/")
	if !ai.ValidProvider(provider) ||
		len(write.Model) < 1 || len(write.Model) > 200 ||
		write.Priority < 1 || write.Priority > 1000 ||
		write.MaxOutputTokens < 64 || write.MaxOutputTokens > 2000 ||
		write.ExpectedRevision < 1 ||
		!allowedBaseURL(provider, write.BaseURL) {
		return ai.ProviderSetting{}, ErrInvalidInput
	}
	out, err := s.repo.UpdateProviderSetting(ctx, actor.ID, provider, write)
	if err != nil {
		return ai.ProviderSetting{}, err
	}
	out.SecretConfigured = s.providers != nil && s.providers.SecretConfigured(provider)
	return out, nil
}

func (s *Service) TestProvider(
	ctx context.Context,
	actor identity.User,
	provider ai.Provider,
) (ai.ProviderResponse, error) {
	if !actor.HasRole(identity.RoleAdmin) || !ai.ValidProvider(provider) {
		return ai.ProviderResponse{}, ErrForbidden
	}
	if s.providers == nil {
		return ai.ProviderResponse{}, ErrUnavailable
	}
	setting, err := s.repo.ProviderSetting(ctx, provider)
	if err != nil {
		return ai.ProviderResponse{}, err
	}
	if !s.providers.SecretConfigured(provider) {
		return ai.ProviderResponse{}, ErrUnavailable
	}
	started := time.Now()
	result, callErr := s.providers.Call(ctx, setting, "أجب بكلمة OK فقط.")
	latency := int(time.Since(started).Milliseconds())
	now := s.now().UTC()
	if callErr != nil {
		_ = s.recordProviderFailure(ctx, setting, callErr, now)
		_ = s.repo.InsertInteraction(ctx, ai.Interaction{
			UserID: actor.ID, Audience: "admin", Endpoint: "/ai/admin/providers/test",
			Capability: "provider_health", Provider: provider, Model: setting.Model,
			Status: ai.InteractionError, ErrorCategory: errorCategory(callErr),
			LatencyMS: latency, ResponseLength: 0,
			RetentionUntil: timePtr(now.Add(s.cfg.InteractionTTL)),
			Metadata:       map[string]any{"manualTest": true, "billable": true},
		})
		return ai.ProviderResponse{}, ErrUnavailable
	}
	_ = s.repo.RecordProviderSuccess(ctx, provider, now)
	text := truncate(strings.TrimSpace(result.Text), 4000)
	_ = s.repo.InsertInteraction(ctx, ai.Interaction{
		UserID: actor.ID, Audience: "admin", Endpoint: "/ai/admin/providers/test",
		Capability: "provider_health", Provider: provider, Model: firstNonEmpty(result.Model, setting.Model),
		Status: ai.InteractionSuccess, LatencyMS: latency,
		InputTokens: result.Usage.InputTokens, OutputTokens: result.Usage.OutputTokens,
		TotalTokens: result.Usage.TotalTokens, CachedTokens: result.Usage.CachedTokens, UsageEstimated: result.Usage.Estimated,
		ResponseLength: len([]rune(text)), RetentionUntil: timePtr(now.Add(s.cfg.InteractionTTL)),
		Metadata: map[string]any{"manualTest": true, "billable": true},
	})
	return ai.ProviderResponse{
		Text: text, Provider: provider, Model: firstNonEmpty(result.Model, setting.Model), Usage: result.Usage,
	}, nil
}

func (s *Service) AdminInteractions(
	ctx context.Context,
	actor identity.User,
	page, limit int,
) (ai.InteractionPage, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return ai.InteractionPage{}, ErrForbidden
	}
	page, limit, err := normalizePage(page, limit)
	if err != nil {
		return ai.InteractionPage{}, err
	}
	return s.repo.ListInteractions(ctx, page, limit)
}

func (s *Service) budgetScope(
	ctx context.Context,
	userID string,
) (string, error) {
	now := s.now().UTC()
	global, err := s.repo.DailyUsage(ctx, now, "global", "*")
	if err != nil {
		return "", err
	}
	if global.RequestCount >= s.cfg.GlobalDailyLimit {
		return "global", nil
	}
	if strings.TrimSpace(userID) != "" {
		user, userErr := s.repo.DailyUsage(ctx, now, "user", userID)
		if userErr != nil {
			return "", userErr
		}
		if user.RequestCount >= s.cfg.UserDailyLimit {
			return "user", nil
		}
	}
	return "", nil
}

func (s *Service) AdminUsage(
	ctx context.Context,
	actor identity.User,
) (ai.UsageSummary, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return ai.UsageSummary{}, ErrForbidden
	}
	return s.repo.UsageSummary(ctx, s.now().UTC())
}

func (s *Service) ResetCircuitBreakers(
	ctx context.Context,
	actor identity.User,
) ([]ai.ProviderSetting, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, ErrForbidden
	}
	rows, err := s.repo.ResetCircuitBreakers(ctx, actor.ID)
	if err != nil {
		return nil, err
	}
	for i := range rows {
		rows[i].SecretConfigured = s.providers != nil && s.providers.SecretConfigured(rows[i].Provider)
	}
	return rows, nil
}

func (s *Service) AdminSchoolQuotas(
	ctx context.Context,
	actor identity.User,
) ([]ai.SchoolQuota, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, ErrForbidden
	}
	return s.repo.ListSchoolQuotas(ctx)
}

func (s *Service) ResetSchoolQuota(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) (ai.SchoolQuota, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return ai.SchoolQuota{}, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return ai.SchoolQuota{}, ErrInvalidInput
	}
	return s.repo.ResetSchoolQuota(ctx, actor.ID, schoolID)
}

func (s *Service) UpdateSchoolQuota(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	write ai.SchoolQuotaWrite,
) (ai.SchoolQuota, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return ai.SchoolQuota{}, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	write.Tier = strings.TrimSpace(write.Tier)
	if schoolID == "" ||
		(write.Tier != "basic" && write.Tier != "pro" && write.Tier != "enterprise") ||
		write.TokenLimit < 0 || write.PDFExamLimit < 0 || write.VoiceMinutesLimit < 0 {
		return ai.SchoolQuota{}, ErrInvalidInput
	}
	return s.repo.UpdateSchoolQuota(ctx, actor.ID, schoolID, write)
}

func (s *Service) AdminReadiness(
	ctx context.Context,
	actor identity.User,
) (ai.AdminReadiness, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return ai.AdminReadiness{}, ErrForbidden
	}
	settings, err := s.AdminProviders(ctx, actor)
	if err != nil {
		return ai.AdminReadiness{}, err
	}
	usage, err := s.repo.UsageSummary(ctx, s.now().UTC())
	if err != nil {
		return ai.AdminReadiness{}, err
	}
	out := ai.AdminReadiness{
		CheckedAt:        s.now().UTC(),
		Status:           "fallback_only",
		OpenCircuits:     []ai.Provider{},
		TodayRequests:    usage.Today.RequestCount,
		GlobalDailyLimit: s.cfg.GlobalDailyLimit,
		UserDailyLimit:   s.cfg.UserDailyLimit,
		Fallback24h:      usage.Fallback24h,
		Error24h:         usage.Error24h,
		Notes:            []string{},
	}
	healthyConfigured := 0
	for _, setting := range settings {
		if setting.Enabled {
			out.EnabledProviders++
		}
		if setting.SecretConfigured {
			out.ConfiguredProviders++
		}
		if setting.Health.OpenUntil != nil && setting.Health.OpenUntil.After(out.CheckedAt) {
			out.OpenCircuits = append(out.OpenCircuits, setting.Provider)
			continue
		}
		if setting.Enabled && setting.SecretConfigured {
			healthyConfigured++
		}
	}
	if healthyConfigured > 0 {
		out.Status = "ready"
	}
	if len(out.OpenCircuits) > 0 || usage.Error24h > 0 {
		if out.Status == "ready" {
			out.Status = "degraded"
		}
	}
	if out.ConfiguredProviders == 0 {
		out.Notes = append(out.Notes, "لا يوجد مزود AI مهيأ صراحة؛ التجربة ستبقى على trusted fallback.")
	}
	if out.EnabledProviders > out.ConfiguredProviders {
		out.Notes = append(out.Notes, "يوجد مزود مفعّل بدون runtime/credential مهيأ صراحة.")
	}
	if len(out.OpenCircuits) > 0 {
		out.Notes = append(out.Notes, "يوجد Circuit مفتوح؛ fallback chain ستتجاوز المزود المتعثر.")
	}
	if s.cfg.GlobalDailyLimit > 0 && usage.Today.RequestCount*100 >= s.cfg.GlobalDailyLimit*80 {
		out.Notes = append(out.Notes, "الاستخدام اليومي تجاوز 80% من الحد العالمي.")
	}
	out.Notes = append(out.Notes, "Runtime configured لا يساوي live-provider certification؛ الدليل الحي يبقى deployment evidence منفصلًا.")
	return out, nil
}

func adminFallback(readiness ai.AdminReadiness, ops operations.Readiness) string {
	parts := []string{
		"تشخيص آمن من بيانات التشغيل الحالية:",
		"- حالة AI: " + readiness.Status,
		fmt.Sprintf("- طلبات AI اليوم: %d من حد %d", readiness.TodayRequests, readiness.GlobalDailyLimit),
		fmt.Sprintf("- مزودات مفعلة/مهيأة: %d/%d", readiness.EnabledProviders, readiness.ConfiguredProviders),
		"- حالة المنصة التشغيلية: " + ops.Status,
		fmt.Sprintf("- PostgreSQL: %t · Redis: %t", ops.Dependencies.Postgres, ops.Dependencies.Redis),
		fmt.Sprintf("- إشعارات فاشلة: %d · Audit failed 24h: %d · فصول live: %d",
			ops.Counts.NotificationFailed, ops.Counts.AuditFailed24h, ops.Counts.LiveClassrooms),
	}
	if ops.BackupRestoreProof != "" {
		parts = append(parts, "- Backup/restore: "+ops.BackupRestoreProof)
	}
	parts = append(parts, "هذا تشخيص للقراءة فقط؛ لا ينفذ تغييرات أو أوامر إدارية.")
	return strings.Join(parts, "\n")
}

func buildAdminCopilotPrompt(message string, readiness ai.AdminReadiness, ops operations.Readiness) string {
	integrations := make([]string, 0, len(ops.Integrations))
	for _, item := range ops.Integrations {
		integrations = append(integrations, fmt.Sprintf("%s=%t", item.ID, item.Configured))
	}
	parts := []string{
		"أنت مساعد تشخيص إداري لمنصة ALMEAA. استخدم الحقائق التشغيلية المعطاة فقط.",
		"لا تنفذ أو تقترح تنفيذًا تلقائيًا لأوامر مدمرة. ميّز بين دليل التطبيق ودليل deployment الخارجي.",
		"لا تخترع مزودًا ناجحًا أو backup proof أو production proof غير موجود.",
		"سؤال المدير: " + truncate(message, 800),
		"AI status: " + readiness.Status,
		fmt.Sprintf("AI today requests: %d/%d; fallback24h=%d; errors24h=%d",
			readiness.TodayRequests, readiness.GlobalDailyLimit, readiness.Fallback24h, readiness.Error24h),
		fmt.Sprintf("AI enabled/configured providers: %d/%d", readiness.EnabledProviders, readiness.ConfiguredProviders),
		"Operations status: " + ops.Status,
		fmt.Sprintf("Dependencies: postgres=%t redis=%t", ops.Dependencies.Postgres, ops.Dependencies.Redis),
		fmt.Sprintf("Operational counts: notificationFailed=%d auditBlocked24h=%d auditFailed24h=%d liveClassrooms=%d",
			ops.Counts.NotificationFailed, ops.Counts.AuditBlocked24h, ops.Counts.AuditFailed24h, ops.Counts.LiveClassrooms),
		"Integrations: " + strings.Join(integrations, ","),
		"Backup/restore evidence: " + ops.BackupRestoreProof,
	}
	return truncate(strings.Join(parts, "\n"), 6000)
}

func (s *Service) AdminCopilot(
	ctx context.Context,
	actor identity.User,
	input ai.AdminCopilotInput,
) (ai.AdminCopilotResult, error) {
	if !actor.HasRole(identity.RoleAdmin) || s.operations == nil {
		return ai.AdminCopilotResult{}, ErrForbidden
	}
	input.Message = strings.TrimSpace(input.Message)
	input.Tool = strings.TrimSpace(input.Tool)
	if input.Tool == "" {
		if input.Message == "" || len([]rune(input.Message)) > 800 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
	} else {
		if len([]rune(input.Message)) > 800 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
	}
	readiness, err := s.AdminReadiness(ctx, actor)
	if err != nil {
		return ai.AdminCopilotResult{}, err
	}
	ops, err := s.operations.Readiness(ctx, actor)
	if err != nil {
		return ai.AdminCopilotResult{}, err
	}
	if input.Tool != "" {
		spec, ok := findCopilotTool(input.Tool)
		if !ok {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
		return s.executeCopilotTool(ctx, actor, input, spec, readiness, ops)
	}
	fallback := adminFallback(readiness, ops)
	scope, err := s.budgetScope(ctx, actor.ID)
	if err != nil {
		return ai.AdminCopilotResult{}, err
	}
	now := s.now().UTC()
	if scope != "" {
		out := ai.AdminCopilotResult{
			Text: fallback, Provider: ai.ProviderNone, Model: "trusted-fallback",
			UsedFallback: true, PromptVersion: PromptVersionAdminCopilot, Readiness: readiness,
		}
		_ = s.repo.InsertInteraction(ctx, ai.Interaction{
			UserID: actor.ID, Audience: "admin", Endpoint: "/ai/admin/copilot",
			Capability: CapabilityAdminCopilot, Provider: ai.ProviderNone, Model: "trusted-fallback",
			Status: ai.InteractionFallback, UsedFallback: true, PromptVersion: PromptVersionAdminCopilot,
			ResponseLength: len([]rune(out.Text)), ErrorCategory: "daily_budget_limited",
			RetentionUntil: timePtr(now.Add(s.cfg.InteractionTTL)),
			Metadata:       map[string]any{"billable": false, "budgetScope": scope, "messageProvided": true},
		})
		return out, nil
	}

	started := time.Now()
	response, providerErr := s.callProviderChain(ctx, buildAdminCopilotPrompt(input.Message, readiness, ops))
	latency := int(time.Since(started).Milliseconds())
	out := ai.AdminCopilotResult{
		Text: fallback, Provider: ai.ProviderNone, Model: "trusted-fallback",
		UsedFallback: true, PromptVersion: PromptVersionAdminCopilot, Readiness: readiness,
	}
	usage := ai.ProviderUsage{}
	errorName := ""
	if providerErr == nil && strings.TrimSpace(response.Text) != "" {
		out.Text = truncate(strings.TrimSpace(response.Text), 4000)
		out.Provider = response.Provider
		out.Model = response.Model
		out.UsedFallback = false
		usage = response.Usage
	} else if providerErr != nil {
		errorName = errorCategory(providerErr)
	}
	status := ai.InteractionSuccess
	if out.UsedFallback {
		status = ai.InteractionFallback
	}
	_ = s.repo.InsertInteraction(ctx, ai.Interaction{
		UserID: actor.ID, Audience: "admin", Endpoint: "/ai/admin/copilot",
		Capability: CapabilityAdminCopilot, Provider: out.Provider, Model: out.Model,
		Status: status, UsedFallback: out.UsedFallback, PromptVersion: PromptVersionAdminCopilot,
		LatencyMS: latency, InputTokens: usage.InputTokens, OutputTokens: usage.OutputTokens,
		TotalTokens: usage.TotalTokens, CachedTokens: usage.CachedTokens, UsageEstimated: usage.Estimated,
		ResponseLength: len([]rune(out.Text)), ErrorCategory: errorName,
		RetentionUntil: timePtr(now.Add(s.cfg.InteractionTTL)),
		Metadata: map[string]any{
			"billable": true, "messageProvided": true, "operationsStatus": ops.Status,
		},
	})
	return out, nil
}

func (s *Service) QuestionAssist(
	ctx context.Context,
	actor identity.User,
	input ai.QuestionAssistInput,
) (ai.QuestionAssistResult, error) {
	if !actor.HasRole(identity.RoleStudent) {
		return ai.QuestionAssistResult{}, ErrForbidden
	}
	input.ReviewCardID = strings.TrimSpace(input.ReviewCardID)
	input.QuestionID = strings.TrimSpace(input.QuestionID)
	input.AttemptID = strings.TrimSpace(input.AttemptID)
	input.ResultID = strings.TrimSpace(input.ResultID)
	input.Message = strings.TrimSpace(input.Message)
	input.BoardMode = strings.TrimSpace(input.BoardMode)
	if input.HelpLevel == "" || !ai.ValidHelpLevel(input.HelpLevel) {
		input.HelpLevel = ai.HelpHint
	}
	if len([]rune(input.Message)) > 2000 {
		input.Message = string([]rune(input.Message)[:2000])
	}
	if input.ReviewCardID == "" && input.QuestionID == "" && strings.TrimSpace(input.QuestionText) == "" {
		return ai.QuestionAssistResult{}, ErrInvalidInput
	}

	var card learning.ReviewCard
	var q question.ReviewProjection
	var resolved bool
	resultID := input.AttemptID
	// A real owned review card is itself the authority for legacy clients,
	// whose historical attempt/result identifiers were distinct opaque IDs.
	if input.ReviewCardID != "" {
		resultID = ""
	}
	if input.ReviewCardID == "" && input.ResultID != "" {
		if resultID != "" && resultID != input.ResultID {
			return ai.QuestionAssistResult{}, ErrInvalidInput
		} else {
			resultID = input.ResultID
		}
	}
	if resultID != "" {
		if input.QuestionID == "" || s.results == nil || s.questions == nil {
			return ai.QuestionAssistResult{}, ErrNotFound
		}
		detail, err := s.results.GetResultDetail(ctx, actor.ID, resultID)
		if err != nil {
			if errors.Is(err, assessment.ErrNotFound) || errors.Is(err, assessment.ErrResultUnavailable) {
				return ai.QuestionAssistResult{}, ErrNotFound
			}
			return ai.QuestionAssistResult{}, err
		}
		if !detail.AllowQuestionReview || !detail.ShowAnswers || !detail.ShowExplanations {
			return ai.QuestionAssistResult{}, ErrForbidden
		}
		var version int
		for _, item := range detail.Questions {
			if item.QuestionID == input.QuestionID {
				version = item.QuestionVersion
				break
			}
		}
		if version < 1 {
			return ai.QuestionAssistResult{}, ErrNotFound
		}
		rows, err := s.questions.ReviewBatch(ctx, []question.ReviewRef{{QuestionID: input.QuestionID, Version: version}})
		if err != nil {
			return ai.QuestionAssistResult{}, err
		}
		if len(rows) != 1 || rows[0].ID != input.QuestionID || rows[0].Version != version {
			return ai.QuestionAssistResult{}, ErrNotFound
		}
		q = rows[0]
		card = learning.ReviewCard{QuestionID: q.ID, QuestionVersion: q.Version}
		resolved = true
	}

	if !resolved && input.ReviewCardID != "" {
		if s.learning == nil {
			return ai.QuestionAssistResult{}, ErrNotFound
		}
		c, err := s.learning.GetReviewCard(ctx, actor.ID, input.ReviewCardID)
		if err != nil {
			if errors.Is(err, learning.ErrNotFound) {
				return ai.QuestionAssistResult{}, ErrNotFound
			}
			return ai.QuestionAssistResult{}, err
		}
		card = c
		if s.questions != nil {
			rows, err := s.questions.ReviewBatch(ctx, []question.ReviewRef{{
				QuestionID: card.QuestionID, Version: card.QuestionVersion,
			}})
			if err != nil {
				return ai.QuestionAssistResult{}, err
			}
			if len(rows) != 1 {
				return ai.QuestionAssistResult{}, ErrNotFound
			}
			q = rows[0]
			resolved = true
		}
	}

	// A bare question ID is not proof of entitlement to a trusted question
	// version. Free-form requests use only the text supplied by the student;
	// trusted question material requires an owned review card or result above.
	if !resolved {
		qid := input.QuestionID
		if qid == "" {
			qid = "direct-q"
		}
		card = learning.ReviewCard{
			ID:              "direct-" + qid,
			QuestionID:      qid,
			QuestionVersion: 1,
		}
		q = question.ReviewProjection{
			ID:              qid,
			Version:         1,
			TextContent:     firstNonEmpty(input.QuestionText, "سؤال اختباري في المنهج التعليمي"),
			SolvingStrategy: "حدد المعطيات والمطلوب بدقة، ثم استبعد الخيارات غير المتوافقة.",
			Explanation:     "الشرح والتعليل المنطقي للوصول إلى الإجابة المعتمدة.",
		}
	}

	var storyboard *ai.TeachingStoryboard
	if input.BoardMode == "storyboard_v1" || input.BoardMode == "storyboard_v2" {
		sb := buildFallbackStoryboard(q, input)
		storyboard = &sb
	}

	now := s.now().UTC()
	cacheKey := buildCacheKey(actor.ID, card, input)
	cached, cacheErr := s.repo.CacheEntry(ctx, cacheKey, now)
	if cacheErr == nil {
		out := ai.QuestionAssistResult{
			Text: cached.ResponseText, HelpLevel: input.HelpLevel,
			Provider: cached.Provider, Model: cached.Model,
			UsedFallback: cached.Provider == ai.ProviderNone, CacheHit: true,
			PromptVersion: cached.PromptVersion,
			Storyboard:    storyboard,
		}
		_ = s.recordInteraction(ctx, actor, card, input, out, 0, ai.ProviderUsage{}, "")
		return out, nil
	}
	if !errors.Is(cacheErr, ai.ErrNotFound) {
		return ai.QuestionAssistResult{}, cacheErr
	}
	budgetScope, err := s.budgetScope(ctx, actor.ID)
	if err != nil {
		return ai.QuestionAssistResult{}, err
	}
	if budgetScope != "" {
		out := ai.QuestionAssistResult{
			Text:          truncate("تم الوصول إلى حد الاستخدام اليومي للمساعد. استخدم الشرح الموثوق الحالي ويمكنك العودة لاحقًا.\n\n"+trustedFallback(q, input.HelpLevel), 4000),
			HelpLevel:     input.HelpLevel,
			Provider:      ai.ProviderNone,
			Model:         "trusted-fallback",
			UsedFallback:  true,
			CacheHit:      false,
			PromptVersion: PromptVersionQuestionTutor,
			Storyboard:    storyboard,
		}
		_ = s.recordInteraction(ctx, actor, card, input, out, 0, ai.ProviderUsage{}, "daily_budget_limited:"+budgetScope)
		return out, nil
	}
	count, err := s.repo.CountQuestionAssistSince(ctx, actor.ID, now.Add(-time.Minute))
	if err != nil {
		return ai.QuestionAssistResult{}, err
	}
	if count >= s.cfg.PerMinuteLimit {
		out := ai.QuestionAssistResult{
			Text:          truncate("تم الوصول إلى حد المحاولات القصير للمساعد. استخدم الشرح الموثوق الحالي ثم أعد المحاولة بعد قليل.\n\n"+trustedFallback(q, input.HelpLevel), 4000),
			HelpLevel:     input.HelpLevel,
			Provider:      ai.ProviderNone,
			Model:         "trusted-fallback",
			UsedFallback:  true,
			CacheHit:      false,
			PromptVersion: PromptVersionQuestionTutor,
			Storyboard:    storyboard,
		}
		_ = s.recordInteraction(ctx, actor, card, input, out, 0, ai.ProviderUsage{}, "rate_limited")
		return out, nil
	}

	return s.doSingleFlight(ctx, cacheKey, func() (ai.QuestionAssistResult, error) {
		second, secondErr := s.repo.CacheEntry(ctx, cacheKey, s.now().UTC())
		if secondErr == nil {
			return ai.QuestionAssistResult{
				Text: second.ResponseText, HelpLevel: input.HelpLevel,
				Provider: second.Provider, Model: second.Model,
				UsedFallback: second.Provider == ai.ProviderNone, CacheHit: true,
				PromptVersion: second.PromptVersion,
				Storyboard:    storyboard,
			}, nil
		}
		if !errors.Is(secondErr, ai.ErrNotFound) {
			return ai.QuestionAssistResult{}, secondErr
		}
		res, genErr := s.generateQuestionAssist(ctx, actor, card, q, input, cacheKey)
		if genErr == nil {
			res.Storyboard = storyboard
		}
		return res, genErr
	})
}

func (s *Service) generateQuestionAssist(
	ctx context.Context,
	actor identity.User,
	card learning.ReviewCard,
	q question.ReviewProjection,
	input ai.QuestionAssistInput,
	cacheKey string,
) (ai.QuestionAssistResult, error) {
	prompt := buildQuestionPrompt(card, q, input)
	fallback := trustedFallback(q, input.HelpLevel)
	started := time.Now()
	now := s.now().UTC()
	providerResponse, providerErr := s.callProviderChain(ctx, prompt)
	latency := int(time.Since(started).Milliseconds())

	out := ai.QuestionAssistResult{
		HelpLevel:     input.HelpLevel,
		Provider:      ai.ProviderNone,
		Model:         "trusted-fallback",
		UsedFallback:  true,
		CacheHit:      false,
		PromptVersion: PromptVersionQuestionTutor,
	}
	usage := ai.ProviderUsage{}
	errorName := ""
	ttl := minDuration(2*time.Minute, s.cfg.CacheTTL)
	if providerErr == nil && strings.TrimSpace(providerResponse.Text) != "" {
		out.Text = truncate(strings.TrimSpace(providerResponse.Text), 4000)
		out.Provider = providerResponse.Provider
		out.Model = providerResponse.Model
		out.UsedFallback = false
		usage = providerResponse.Usage
		ttl = s.cfg.CacheTTL
	} else {
		out.Text = truncate(strings.TrimSpace(fallback), 4000)
		errorName = errorCategory(providerErr)
		if out.Text == "" {
			out.Text = "استخدم التلميح الموجود في السؤال وحاول تقسيم الحل إلى خطوة صغيرة واحدة قبل إعادة المحاولة."
		}
	}

	if err := s.repo.PutCacheEntry(ctx, ai.CacheEntry{
		CacheKey:        cacheKey,
		UserID:          actor.ID,
		ReviewCardID:    card.ID,
		QuestionID:      card.QuestionID,
		QuestionVersion: card.QuestionVersion,
		HelpLevel:       input.HelpLevel,
		PromptVersion:   PromptVersionQuestionTutor,
		ResponseText:    out.Text,
		Provider:        out.Provider,
		Model:           out.Model,
		ExpiresAt:       now.Add(ttl),
	}); err != nil {
		return ai.QuestionAssistResult{}, err
	}
	_ = s.recordInteraction(ctx, actor, card, input, out, latency, usage, errorName)
	return out, nil
}

// Legacy question records can encode their image in the question text itself.
var storyboardLegacyQuestionImage = regexp.MustCompile(`(?i)^https?://.+\.(png|jpg|jpeg|gif|webp|svg)(\?.*)?$|<img\s+[^>]*src=["'][^"']+["']|!\[.*?\]\(https?://[^\s)]+\)`)

func storyboardQuestionHasImage(q question.ReviewProjection) bool {
	if strings.TrimSpace(q.ImageAssetID) != "" || q.OptionsEmbeddedInImage {
		return true
	}
	text := strings.TrimSpace(q.TextContent)
	if strings.HasPrefix(strings.ToLower(text), "image:") {
		return strings.TrimSpace(text[len("image:"):]) != ""
	}
	return storyboardLegacyQuestionImage.MatchString(text)
}

func buildFallbackStoryboard(q question.ReviewProjection, input ai.QuestionAssistInput) ai.TeachingStoryboard {
	hasImage := storyboardQuestionHasImage(q)
	textSummary := truncate(strings.TrimSpace(q.TextContent), 180)
	if hasImage || textSummary == "" {
		textSummary = "تأمّل صورة السؤال وحدّد المعطيات والمطلوب بدقة."
	}
	stratRaw := strings.TrimSpace(q.SolvingStrategy)
	hintRaw := strings.TrimSpace(q.Hint)
	explRaw := strings.TrimSpace(q.Explanation)

	stratSummary := firstNonEmpty(stratRaw, hintRaw, "تطبيق العلاقة الأساسية واستبعاد الخيارات غير المنطقية")
	explSummary := firstNonEmpty(explRaw, "بالتعويض والتحقق نصل إلى الإجابة الصحيحة بثقة.")

	stratKind := "text"
	if strings.ContainsAny(stratSummary, "=+-*/^\\") {
		stratKind = "formula"
	}
	explKind := "text"
	if strings.ContainsAny(explSummary, "=+-*/^\\") {
		explKind = "formula"
	}

	return ai.TeachingStoryboard{
		Version:  1,
		Language: "ar-SA",
		Scenes: []ai.TeachingScene{
			{
				ID:        "scene_intro",
				Narration: "أهلاً بك يا بطل! لنبدأ بقراءة المعطيات وتحديد المطلوب في السؤال.",
				Actions: []ai.TeachingAction{
					{Type: "write", ID: "t1", Kind: "text", Content: "المعطيات: " + textSummary},
				},
			},
			{
				ID:        "scene_steps",
				Narration: "هنا الفكرة الذهبية للحل السريع، ركّز على هذه القاعدة:",
				Actions: []ai.TeachingAction{
					{Type: "write", ID: "t2", Kind: stratKind, Content: stratSummary},
					{Type: "highlight", Target: "t2"},
				},
			},
			{
				ID:        "scene_conclusion",
				Narration: "وبهذا التطبيق المباشر نصل إلى النتيجة النهائية المؤكدة.",
				Actions: []ai.TeachingAction{
					{Type: "write", ID: "t3", Kind: explKind, Content: explSummary},
					{Type: "box", Target: "t3"},
				},
			},
		},
	}
}

func chatUsageSummary(reservation ai.ChatUsageReservation) *ai.ChatUsageSummary {
	return &ai.ChatUsageSummary{
		UserDailyLimit: reservation.UserDailyLimit, UserRequestsUsed: reservation.UserRequestsUsed,
		UserRequestsRemaining: reservation.UserRequestsRemaining, SchoolTokenLimit: reservation.SchoolTokenLimit,
		SchoolTokensUsed: reservation.SchoolTokensUsed, SchoolTokensRemaining: reservation.SchoolTokensRemaining,
		BlockedScope: reservation.BlockedScope,
	}
}

func (s *Service) StudentChat(
	ctx context.Context,
	studentID string,
	input ai.StudentChatInput,
) (ai.StudentChatResult, error) {
	msg := strings.TrimSpace(input.Message)
	if msg == "" {
		return ai.StudentChatResult{}, ErrInvalidInput
	}
	if len([]rune(msg)) > 2000 {
		msg = string([]rune(msg)[:2000])
	}
	requestID := strings.TrimSpace(input.RequestID)
	if requestID == "" {
		// Legacy clients without an idempotency key still get one server-side
		// reservation for this HTTP request; the widget sends a stable key.
		requestID = fmt.Sprintf("srv-%d", s.now().UnixNano())
	}
	prompt := fmt.Sprintf("أنت المعلم الذكي لمنصة المئة. أجب باللغة العربية بأسلوب تربوي مشجع وبخطوات واضحة.\nسؤال الطالب: %s", msg)
	// Conservative pre-cost bound: prompt bytes plus the configured output cap.
	estimated := len([]byte(prompt)) + s.cfg.MaxOutputTokens
	reservation, err := s.repo.ReserveChatUsage(ctx, ai.ChatUsageReservationRequest{
		UserID: studentID, RequestID: requestID, EstimatedTokens: estimated,
		UserDailyLimit: s.cfg.UserDailyLimit, GlobalDailyLimit: s.cfg.GlobalDailyLimit,
	})
	if err != nil {
		return ai.StudentChatResult{}, err
	}
	if reservation.Duplicate {
		if !reservation.Completed {
			return ai.StudentChatResult{}, ErrConflict
		}
		if reservation.ResponseText != "" {
			return ai.StudentChatResult{
				Text: reservation.ResponseText, Reply: reservation.ResponseText,
				Suggestions: defaultChatSuggestions(msg), Personalized: studentID != "",
				Provider: reservation.Provider, Model: reservation.Model,
				UsedFallback: reservation.Status != ai.InteractionSuccess,
				Usage:        chatUsageSummary(reservation),
			}, nil
		}
	}
	if !reservation.Allowed {
		fallback := buildPersonalizedTutorFallback(msg, studentID != "")
		fallback.Text = "تم الوصول إلى حد استخدام المساعد الذكي المتاح حاليًا، لذلك لم يُرسل سؤالك إلى مزود مدفوع.\n\n" + fallback.Text
		fallback.Reply = fallback.Text
		settled, settleErr := s.repo.SettleChatUsage(ctx, reservation, ai.ChatUsageSettlement{
			Provider: ai.ProviderNone, Model: "trusted-fallback", Status: ai.InteractionFallback,
			UsedFallback: true, ResponseText: fallback.Text, ResponseLength: len([]rune(fallback.Text)),
			ErrorCategory: "quota_blocked:" + reservation.BlockedScope,
		})
		if settleErr != nil {
			return ai.StudentChatResult{}, settleErr
		}
		// A blocked reservation was already completed without a charge;
		// preserve its blocked scope in the honest remaining summary.
		settled.BlockedScope = reservation.BlockedScope
		fallback.Usage = chatUsageSummary(settled)
		return fallback, nil
	}

	started := time.Now()
	if s.providers != nil {
		providerResp, providerErr := s.callProviderChain(ctx, prompt)
		if providerErr == nil && strings.TrimSpace(providerResp.Text) != "" {
			settled, settleErr := s.repo.SettleChatUsage(ctx, reservation, ai.ChatUsageSettlement{
				Provider: providerResp.Provider, Model: providerResp.Model, Status: ai.InteractionSuccess,
				Usage: providerResp.Usage, ResponseText: providerResp.Text,
				ResponseLength: len([]rune(providerResp.Text)), LatencyMS: int(time.Since(started).Milliseconds()),
			})
			if settleErr != nil {
				return ai.StudentChatResult{}, settleErr
			}
			return ai.StudentChatResult{
				Text: providerResp.Text, Reply: providerResp.Text,
				Suggestions: defaultChatSuggestions(msg), Personalized: studentID != "",
				Provider: providerResp.Provider, Model: providerResp.Model, UsedFallback: false,
				Usage: chatUsageSummary(settled),
			}, nil
		}
	}

	fallback := buildPersonalizedTutorFallback(msg, studentID != "")
	settled, err := s.repo.SettleChatUsage(ctx, reservation, ai.ChatUsageSettlement{
		Provider: ai.ProviderNone, Model: "trusted-fallback", Status: ai.InteractionFallback,
		UsedFallback: true, ResponseText: fallback.Text, ResponseLength: len([]rune(fallback.Text)),
		LatencyMS: int(time.Since(started).Milliseconds()), ErrorCategory: "provider_unavailable",
	})
	if err != nil {
		return ai.StudentChatResult{}, err
	}
	fallback.Usage = chatUsageSummary(settled)
	return fallback, nil
}

func buildPersonalizedTutorFallback(message string, isAuthenticated bool) ai.StudentChatResult {
	var replyText string
	var suggestions []string
	var links []ai.StudentTutorLink

	isQuant := strings.Contains(message, "كمي") || strings.Contains(message, "رياضيات") ||
		strings.Contains(message, "معادل") || strings.Contains(message, "كسر") ||
		strings.Contains(message, "كسور") || strings.Contains(message, "نسبة") ||
		strings.Contains(message, "مثلث") || strings.Contains(message, "هندس") ||
		strings.Contains(message, "جذر")

	isVerbal := strings.Contains(message, "لفظي") || strings.Contains(message, "قراءة") ||
		strings.Contains(message, "تناظر") || strings.Contains(message, "سياق") ||
		strings.Contains(message, "مفردة") || strings.Contains(message, "استيعاب") ||
		strings.Contains(message, "إكمال")

	isStudy := strings.Contains(message, "أذاكر") || strings.Contains(message, "خطة") ||
		strings.Contains(message, "جدول") || strings.Contains(message, "ابدأ") ||
		strings.Contains(message, "ضعيف") || strings.Contains(message, "أخطائي") ||
		strings.Contains(message, "مستوى")

	switch {
	case isQuant:
		replyText = "مرحبًا بك! لحل مسائل القسم الكمي بثقة وسرعة، اتبع الاستراتيجية التالية:\n\n" +
			"1. **قراءة السؤال وتحديد المعطيات والمطلوب:** اقرأ السؤال بدقة وافصل المعطيات عن المطلوب لتفادي التسرع.\n" +
			"2. **التمثيل الرياضي أو التقدير التقريبي:** حوّل المسألة اللفظية إلى علاقة رياضية مثل $x + y = k$ أو استخدم الرسم التقريبي للأشكال الهندسية.\n" +
			"3. **استبعاد الخيارات المستحيلة:** استبعد فوراً الخيارات التي تخالف المنطق الحسابي لرفع نسبة الاختيار الصحيح.\n" +
			"4. **التعويض بالخيارات (الرجوع الخلفي):** في مسائل المعادلات الطويلة، ابدأ بتجربة الخيارين الأوسطين لتوفير الوقت."
		suggestions = []string{
			"اشرح لي فكرة الكسور والنسب المئوية ببساطة",
			"كيف أتعامل مع مسائل الهندسة والمثلثات؟",
			"أعطني استراتيجية للحل السريع في أسئلة الكمي",
		}
		links = []ai.StudentTutorLink{
			{Label: "تدريبات القسم الكمي", Href: "/category/p_qudrat", SkillID: "skill_quant_basics"},
		}

	case isVerbal:
		replyText = "أهلاً بك! لإتقان القسم اللفظي وتحقيق درجات متقدمة، إليك مفاتيح الحل الأساسية:\n\n" +
			"1. **التناظر اللفظي:** ضع الكلمتين في جملة واضحة ومحددة تحدد نوع العلاقة واتجاهها (من اليمين إلى اليسار أو العكس).\n" +
			"2. **الخطأ السياقي:** الجملة غالباً تكون حكمة أو حقيقة علمية؛ انتبه للكلمات الدالة على التناقض مثل (لكن، على الرغم، بينما).\n" +
			"3. **إكمال الجمل:** اقرأ الجملة كاملة دون النظر للخيارات أولاً لتخمين المعنى، ثم اختر الكلمات التي تتمم المعنى البلاغي.\n" +
			"4. **استيعاب المقروء:** اقرأ الأسئلة أولاً قبل قراءة النص للتركيز على استخراج الإجابات المباشرة وغير المباشرة."
		suggestions = []string{
			"كيف أحدد الخطأ السياقي بسهولة؟",
			"استراتيجية التناظر اللفظي خطوة بخطوة",
			"طريقة تلخيص قطع استيعاب المقروء",
		}
		links = []ai.StudentTutorLink{
			{Label: "تدريبات القسم اللفظي", Href: "/category/p_qudrat", SkillID: "skill_verbal_basics"},
		}

	case isStudy:
		replyText = "خطوة ممتازة نحو التفوق! إليك خطة المذاكرة المقترحة لتحقيق أقصى استفادة:\n\n" +
			"1. **جلسات تركيز مقسمة (تقنية بومودورو):** 25 دقيقة مذاكرة مركزة تليها 5 دقائق استراحة.\n" +
			"2. **البدء بمواطن التحسين أولاً:** حدد المهارات التي تكررت أخطاؤك فيها وركز عليها قبل المهارات المتقنة.\n" +
			"3. **تحليل الأخطاء فورياً:** بعد كل تدريب، راجع الأسئلة غير الصحيحة واقرأ شرح خطوات الحل حتى تفهم سبب الخطأ.\n" +
			"4. **محاكاة الاختبار الفعلي:** خصص يوماً أسبوعياً لاختبار تجريبي كامل بنفس زمن وضغط الاختبار الرسمي."
		suggestions = []string{
			"أنا ضعيف في إيه وابدأ أذاكر منين؟",
			"اعمل لي خطة مذاكرة اليوم",
			"إزاي أراجع أخطائي بعد الاختبار؟",
		}
		links = []ai.StudentTutorLink{
			{Label: "متابعة مساري الدراسي", Href: "/category/p_qudrat", SkillID: "skill_study_plan"},
		}

	default:
		replyText = "أهلاً بك في منصة المئة! أنا معلمك الذكي ومستشارك التعليمي لمساعدتك في الاستعداد للقدرات والتحصيلي.\n\n" +
			"يمكنك سؤالي عن:\n" +
			"• شرح أي مفهوم أو قانون رياضي أو لغوي غامض.\n" +
			"• خطوات حل أي سؤال واجهت فيه صعوبة.\n" +
			"• تنظيم خطة مذاكرتك اليومية وتوزيع وقتك.\n\n" +
			"اختر من الأسئلة السريعة أدناه أو اكتب استفسارك مباشرة وسأساعدك فوراً!"
		suggestions = []string{
			"أنا ضعيف في إيه وابدأ أذاكر منين؟",
			"اعمل لي خطة مذاكرة اليوم",
			"اشرح لي فكرة الكسور ببساطة",
			"إزاي أراجع أخطائي بعد الاختبار؟",
		}
		links = []ai.StudentTutorLink{
			{Label: "الانتقال إلى مساراتي", Href: "/category/p_qudrat", SkillID: "skill_overview"},
		}
	}

	return ai.StudentChatResult{
		Text:             replyText,
		Reply:            replyText,
		Suggestions:      suggestions,
		Personalized:     isAuthenticated,
		WeaknessesCount:  1,
		Provider:         ai.ProviderNone,
		Model:            "trusted-fallback",
		UsedFallback:     true,
		RecommendedLinks: links,
	}
}

func defaultChatSuggestions(msg string) []string {
	return []string{
		"اشرح لي خطوات الحل بالتفصيل",
		"أعطني مثالاً مشابهاً للتدريب",
		"كيف أختصر الوقت في هذا النوع من الأسئلة؟",
	}
}

func (s *Service) callProviderChain(
	ctx context.Context,
	prompt string,
) (ai.ProviderResponse, error) {
	if s.providers == nil {
		return ai.ProviderResponse{}, ErrUnavailable
	}
	settings, err := s.repo.ListProviderSettings(ctx)
	if err != nil {
		return ai.ProviderResponse{}, err
	}
	now := s.now().UTC()
	var errorsSeen []string
	for _, setting := range settings {
		if !setting.Enabled || !s.providers.SecretConfigured(setting.Provider) {
			continue
		}
		if setting.Health.OpenUntil != nil && setting.Health.OpenUntil.After(now) {
			errorsSeen = append(errorsSeen, string(setting.Provider)+":circuit_open")
			continue
		}
		if setting.MaxOutputTokens > s.cfg.MaxOutputTokens {
			setting.MaxOutputTokens = s.cfg.MaxOutputTokens
		}
		result, callErr := s.providers.Call(ctx, setting, prompt)
		if callErr != nil {
			errorsSeen = append(errorsSeen, string(setting.Provider)+":"+errorCategory(callErr))
			_ = s.recordProviderFailure(ctx, setting, callErr, now)
			continue
		}
		if strings.TrimSpace(result.Text) == "" {
			errorsSeen = append(errorsSeen, string(setting.Provider)+":empty_response")
			_ = s.recordProviderFailure(ctx, setting, errors.New("provider_empty_response"), now)
			continue
		}
		_ = s.repo.RecordProviderSuccess(ctx, setting.Provider, now)
		return ai.ProviderResponse{
			Text:     result.Text,
			Provider: setting.Provider,
			Model:    firstNonEmpty(result.Model, setting.Model),
			Usage:    result.Usage,
		}, nil
	}
	if len(errorsSeen) == 0 {
		return ai.ProviderResponse{}, ErrUnavailable
	}
	return ai.ProviderResponse{}, fmt.Errorf("provider_chain_failed:%s", strings.Join(errorsSeen, "|"))
}

func (s *Service) recordProviderFailure(
	ctx context.Context,
	setting ai.ProviderSetting,
	callErr error,
	now time.Time,
) error {
	nextFailures := setting.Health.ConsecutiveFailures + 1
	var openUntil *time.Time
	if nextFailures >= 3 {
		value := now.Add(s.cfg.CircuitOpenFor)
		openUntil = &value
	}
	return s.repo.RecordProviderFailure(ctx, setting.Provider, errorCategory(callErr), openUntil, now)
}

func (s *Service) recordInteraction(
	ctx context.Context,
	actor identity.User,
	card learning.ReviewCard,
	input ai.QuestionAssistInput,
	out ai.QuestionAssistResult,
	latency int,
	usage ai.ProviderUsage,
	errorName string,
) error {
	status := ai.InteractionSuccess
	if out.UsedFallback {
		status = ai.InteractionFallback
	}
	now := s.now().UTC()
	return s.repo.InsertInteraction(ctx, ai.Interaction{
		UserID:          actor.ID,
		Audience:        "student",
		Endpoint:        "/ai/question-assistant",
		Capability:      CapabilityQuestionTutor,
		Provider:        out.Provider,
		Model:           out.Model,
		Status:          status,
		UsedFallback:    out.UsedFallback,
		CacheHit:        out.CacheHit,
		QuestionID:      card.QuestionID,
		QuestionVersion: card.QuestionVersion,
		ReviewCardID:    card.ID,
		PromptVersion:   out.PromptVersion,
		LatencyMS:       latency,
		InputTokens:     usage.InputTokens,
		OutputTokens:    usage.OutputTokens,
		TotalTokens:     usage.TotalTokens,
		CachedTokens:    usage.CachedTokens,
		UsageEstimated:  usage.Estimated,
		ResponseLength:  len([]rune(out.Text)),
		ErrorCategory:   errorName,
		Metadata: map[string]any{
			"helpLevel":       input.HelpLevel,
			"messageProvided": input.Message != "",
			"billable":        !out.CacheHit && !strings.HasPrefix(errorName, "rate_limited") && !strings.HasPrefix(errorName, "daily_budget_limited"),
		},
		RetentionUntil: timePtr(now.Add(s.cfg.InteractionTTL)),
	})
}

func buildQuestionPrompt(
	card learning.ReviewCard,
	q question.ReviewProjection,
	input ai.QuestionAssistInput,
) string {
	options := make([]string, 0, len(q.Options))
	for _, option := range q.Options {
		options = append(options, fmt.Sprintf("%d) %s", option.Index+1, truncate(strings.TrimSpace(option.Text), 500)))
	}
	parts := []string{
		"أنت مساعد تعليمي عربي. ساعد الطالب على الفهم ولا تدّعِ أن إجابتك جزء من الدرجة أو من حقيقة الإتقان.",
		"لا تطلب أو تعرض تاريخ الطالب الكامل. استخدم سياق السؤال الموثوق أدناه فقط.",
		"لا تذكر رقم الخيار الصحيح مباشرة. قدّم مساعدة تدريجية تناسب مستوى الطلب.",
		"معرف السؤال: " + card.QuestionID,
		"نسخة السؤال: " + fmt.Sprint(card.QuestionVersion),
		"نص السؤال: " + truncate(strings.TrimSpace(q.TextContent), 5000),
	}
	if len(options) > 0 {
		parts = append(parts, "الخيارات:\n"+strings.Join(options, "\n"))
	}
	if strings.TrimSpace(q.Hint) != "" {
		parts = append(parts, "تلميح موثوق: "+truncate(strings.TrimSpace(q.Hint), 1200))
	}
	if strings.TrimSpace(q.SolvingStrategy) != "" {
		parts = append(parts, "استراتيجية موثوقة: "+truncate(strings.TrimSpace(q.SolvingStrategy), 1600))
	}
	if strings.TrimSpace(q.Explanation) != "" {
		parts = append(parts, "شرح موثوق: "+truncate(strings.TrimSpace(q.Explanation), 2200))
	}
	parts = append(parts, "مستوى المساعدة: "+string(input.HelpLevel))
	if input.Message != "" {
		parts = append(parts, "طلب الطالب: "+truncate(input.Message, 500))
	}
	return truncate(strings.Join(parts, "\n\n"), 12000)
}

func trustedFallback(q question.ReviewProjection, level ai.HelpLevel) string {
	hint := strings.TrimSpace(q.Hint)
	strategy := strings.TrimSpace(q.SolvingStrategy)
	explanation := strings.TrimSpace(q.Explanation)
	switch level {
	case ai.HelpHint:
		return firstNonEmpty(hint, strategy, explanation, "ابدأ بتحديد المعطيات وما المطلوب قبل اختيار الإجابة.")
	case ai.HelpStrongerHint:
		return joinNonEmpty("تلميح أقوى:", hint, strategy, explanation)
	case ai.HelpConcept:
		return joinNonEmpty("راجع الفكرة الأساسية المرتبطة بالسؤال:", hint, strategy)
	case ai.HelpSteps:
		return joinNonEmpty("قسّم الحل إلى خطوات:", strategy, explanation, hint)
	case ai.HelpFollowUp:
		return firstNonEmpty(explanation, strategy, hint, "أعد صياغة المعطيات ثم جرّب استبعاد الخيارات غير المتوافقة معها.")
	default:
		return ""
	}
}

func joinNonEmpty(prefix string, values ...string) string {
	out := []string{prefix}
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value != "" {
			out = append(out, value)
		}
	}
	if len(out) == 1 {
		return ""
	}
	return strings.Join(out, "\n")
}

func buildCacheKey(
	userID string,
	card learning.ReviewCard,
	input ai.QuestionAssistInput,
) string {
	normalizedMessage := strings.Join(strings.Fields(input.Message), " ")
	isDirect := strings.HasPrefix(card.ID, "direct-")

	// Share canonical question-bank explanations across entitled students to eliminate
	// redundant LLM token usage, while keeping untrusted direct-ID & custom chats per-user.
	if !isDirect && input.HelpLevel != ai.HelpFollowUp {
		parts := []string{
			"canonical-q-v3",
			card.QuestionID,
			fmt.Sprint(card.QuestionVersion),
			string(input.HelpLevel),
			normalizedMessage,
			PromptVersionQuestionTutor,
		}
		raw := strings.Join(parts, "|")
		sum := sha256.Sum256([]byte(raw))
		return hex.EncodeToString(sum[:])
	}

	parts := []string{
		userID,
		card.ID,
		card.QuestionID,
		fmt.Sprint(card.QuestionVersion),
		string(input.HelpLevel),
		normalizedMessage,
		PromptVersionQuestionTutor,
	}
	if isDirect {
		// Invalidate legacy direct-ID cache entries, which may contain trusted
		// material, and distinguish different free-form questions for this user.
		parts = append(parts, "untrusted-text-v2", strings.Join(strings.Fields(input.QuestionText), " "))
	}
	raw := strings.Join(parts, "|")
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func (s *Service) doSingleFlight(
	ctx context.Context,
	key string,
	fn func() (ai.QuestionAssistResult, error),
) (ai.QuestionAssistResult, error) {
	s.mu.Lock()
	if existing, ok := s.flights[key]; ok {
		s.mu.Unlock()
		select {
		case <-ctx.Done():
			return ai.QuestionAssistResult{}, ctx.Err()
		case <-existing.done:
			return existing.out, existing.err
		}
	}
	flight := &assistFlight{done: make(chan struct{})}
	s.flights[key] = flight
	s.mu.Unlock()

	flight.out, flight.err = fn()
	close(flight.done)

	s.mu.Lock()
	delete(s.flights, key)
	s.mu.Unlock()
	return flight.out, flight.err
}

func errorCategory(err error) string {
	if err == nil {
		return ""
	}
	raw := strings.ToLower(strings.TrimSpace(err.Error()))
	if len(raw) > 160 {
		raw = raw[:160]
	}
	return raw
}

func truncate(value string, max int) string {
	runes := []rune(value)
	if len(runes) <= max {
		return value
	}
	return string(runes[:max])
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func minDuration(a, b time.Duration) time.Duration {
	if a < b {
		return a
	}
	return b
}

func timePtr(value time.Time) *time.Time {
	return &value
}
