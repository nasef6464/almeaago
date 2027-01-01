package application

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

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
		rows[i].SecretConfigured = s.providerConfigured(ctx, rows[i].Provider)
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
	out.SecretConfigured = s.providerConfigured(ctx, provider)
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
	if !s.providerReady(ctx, provider, s.now().UTC()) {
		return ai.ProviderResponse{}, ErrUnavailable
	}
	store, ok := s.repo.(providerBudgetStore)
	if !ok {
		return ai.ProviderResponse{}, ErrUnavailable
	}
	reserveCtx, reserveCancel := context.WithTimeout(ctx, 2*time.Second)
	id, err := store.ReserveProviderBudget(reserveCtx, ai.ProviderBudgetReservation{
		Capability: ai.BudgetProviderHealth, UserID: actor.ID,
		GlobalLimit: s.cfg.GlobalDailyLimit, UserLimit: s.cfg.UserDailyLimit,
		RetentionUntil: s.now().UTC().Add(s.cfg.InteractionTTL),
	})
	reserveCancel()
	if errors.Is(err, ai.ErrProviderBudget) {
		return ai.ProviderResponse{}, ai.ErrProviderBudget
	}
	if err != nil || id == "" {
		return ai.ProviderResponse{}, ErrUnavailable
	}
	started := time.Now()
	dispatched := false
	result, callErr := s.callProviderWithCredentials(ctx, setting, "أجب بكلمة OK فقط.", nil, false, false, func() { dispatched = true })
	latency := int(time.Since(started).Milliseconds())
	now := s.now().UTC()
	finish := ai.ProviderBudgetFinish{
		Capability: ai.BudgetProviderHealth, InteractionID: id, Dispatched: dispatched,
		Provider: provider, Model: firstNonEmpty(result.Model, setting.Model), Status: ai.InteractionError,
		LatencyMS: latency,
	}
	if callErr != nil {
		// Only a failure after client entry can affect provider health. Contention
		// or unavailable credentials did not contact the provider.
		if dispatched && !credentialAttemptsUnavailable(callErr) {
			finish.ErrorCategory = "provider_probe_failed"
			_ = s.recordProviderFailure(ctx, setting, callErr, now)
		}
		finishAdminProviderBudget(ctx, store, finish)
		return ai.ProviderResponse{}, ErrUnavailable
	}
	text := truncate(strings.TrimSpace(result.Text), 4000)
	finish.Status, finish.Usage, finish.ResponseLength, finish.ErrorCategory = ai.InteractionSuccess, result.Usage, len([]rune(text)), ""
	finishAdminProviderBudget(ctx, store, finish)
	_ = s.repo.RecordProviderSuccess(ctx, provider, now)
	return ai.ProviderResponse{
		Text: text, Provider: provider, Model: finish.Model, Usage: result.Usage,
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
		rows[i].SecretConfigured = s.providerConfigured(ctx, rows[i].Provider)
	}
	return rows, nil
}

// AdminSchoolQuotas returns one page (probed with limit+1 rows by the
// repository) so schools past the first 100 are reachable by page.
func (s *Service) AdminSchoolQuotas(
	ctx context.Context,
	actor identity.User,
	page, limit int,
) ([]ai.SchoolQuota, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, ErrForbidden
	}
	// Platform-wide page cap: beyond 10000 the repository offset
	// (page-1)*limit can overflow int into a negative OFFSET (500).
	if page > 10000 {
		return nil, ErrInvalidInput
	}
	if page <= 0 {
		page = 1
	}
	if limit <= 0 {
		limit = 100
	}
	if limit > 100 {
		limit = 100
	}
	return s.repo.ListSchoolQuotas(ctx, page, limit)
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
	out := ai.AdminCopilotResult{
		Text: adminFallback(readiness, ops), Provider: ai.ProviderNone, Model: "trusted-fallback",
		UsedFallback: true, PromptVersion: PromptVersionAdminCopilot, Readiness: readiness,
	}
	store, ok := s.repo.(providerBudgetStore)
	if !ok || s.providers == nil {
		return s.offlineAdminCopilot(ctx, actor.ID, out, "budget_unavailable"), nil
	}
	reserveCtx, reserveCancel := context.WithTimeout(ctx, 2*time.Second)
	id, err := store.ReserveProviderBudget(reserveCtx, ai.ProviderBudgetReservation{
		Capability: ai.BudgetAdminCopilot, UserID: actor.ID,
		GlobalLimit: s.cfg.GlobalDailyLimit, UserLimit: s.cfg.UserDailyLimit,
		RetentionUntil: s.now().UTC().Add(s.cfg.InteractionTTL),
	})
	reserveCancel()
	if err != nil || id == "" {
		category := "budget_unavailable"
		if errors.Is(err, ai.ErrProviderBudget) {
			category = "daily_budget_limited"
		}
		return s.offlineAdminCopilot(ctx, actor.ID, out, category), nil
	}

	started := time.Now()
	dispatched := false
	response, providerErr := s.callProviderChain(ctx, buildAdminCopilotPrompt(input.Message, readiness, ops), func() { dispatched = true })
	finish := ai.ProviderBudgetFinish{
		Capability: ai.BudgetAdminCopilot, InteractionID: id, Dispatched: dispatched,
		Provider: ai.ProviderNone, Model: "trusted-fallback", Status: ai.InteractionFallback,
		LatencyMS: int(time.Since(started).Milliseconds()),
	}
	if providerErr == nil && strings.TrimSpace(response.Text) != "" {
		out.Text = truncate(strings.TrimSpace(response.Text), 4000)
		out.Provider, out.Model, out.UsedFallback = response.Provider, response.Model, false
		finish.Provider, finish.Model, finish.Status, finish.Usage, finish.ErrorCategory = response.Provider, response.Model, ai.InteractionSuccess, response.Usage, ""
	}
	finish.ResponseLength = len([]rune(out.Text))
	finishAdminProviderBudget(ctx, store, finish)
	return out, nil
}

// Finalization is bounded but independent of client cancellation. An ambiguous
// commit retains the reservation rather than risking an unaccounted dispatch.
func finishAdminProviderBudget(ctx context.Context, store providerBudgetStore, finish ai.ProviderBudgetFinish) {
	finishCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	if err := store.FinishProviderBudget(finishCtx, finish); err != nil {
		slog.WarnContext(finishCtx, "AI admin accounting finalization failed; reserved budget retained")
	}
}

func (s *Service) offlineAdminCopilot(ctx context.Context, userID string, out ai.AdminCopilotResult, category string) ai.AdminCopilotResult {
	auditCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = s.repo.InsertInteraction(auditCtx, ai.Interaction{
		UserID: userID, Audience: "admin", Endpoint: "/ai/admin/copilot",
		Capability: CapabilityAdminCopilot, Provider: ai.ProviderNone, Model: "trusted-fallback",
		Status: ai.InteractionFallback, UsedFallback: true, PromptVersion: PromptVersionAdminCopilot,
		ResponseLength: len([]rune(out.Text)), ErrorCategory: category,
		RetentionUntil: timePtr(s.now().UTC().Add(s.cfg.InteractionTTL)),
		Metadata:       map[string]any{"billable": false, "messageProvided": true},
	})
	return out
}
