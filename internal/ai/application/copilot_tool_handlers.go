package application

import (
	"context"
	"fmt"
	"strings"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

// OpsReadiness keeps the original deterministic ops.readiness handler.
func (s *Service) copilotToolOpsReadiness(input ai.AdminCopilotInput, ops operations.Readiness) (string, any, error) {
	var (
		text     string
		toolData any
	)
	if len(input.Params) > 0 {
		return "", nil, ErrInvalidInput
	}
	text = fmt.Sprintf(
		"حالة التشغيل: %s | Postgres=%t | Redis=%t | فشل الإشعارات=%d | تدقيق فاشل(24س)=%d | تدقيق محجوب(24س)=%d | دليل النسخ=%s.",
		ops.Status, ops.Dependencies.Postgres, ops.Dependencies.Redis,
		ops.Counts.NotificationFailed, ops.Counts.AuditFailed24h, ops.Counts.AuditBlocked24h, ops.BackupRestoreProof,
	)
	toolData = ops

	return text, toolData, nil
}

// OpsAuditRecent keeps the original deterministic ops.audit.recent handler.
func (s *Service) copilotToolOpsAuditRecent(ctx context.Context, actor identity.User, input ai.AdminCopilotInput) (string, any, error) {
	var (
		text     string
		toolData any
	)
	for k := range input.Params {
		if k != "limit" && k != "status" {
			return "", nil, ErrInvalidInput
		}
	}
	auditReader, ok := s.operations.(OperationsAuditReader)
	if !ok {
		return "", nil, ErrForbidden
	}
	limit := 10
	if rawLimitAny, exists := input.Params["limit"]; exists {
		rawLimit, ok := rawLimitAny.(float64)
		if !ok || rawLimit != float64(int(rawLimit)) || int(rawLimit) < 1 || int(rawLimit) > 20 {
			return "", nil, ErrInvalidInput
		}
		limit = int(rawLimit)
	}
	statusFilter := operations.AuditStatus("")
	if rawStatusAny, exists := input.Params["status"]; exists {
		rawStatus, ok := rawStatusAny.(string)
		if !ok {
			return "", nil, ErrInvalidInput
		}
		trimmed := operations.AuditStatus(strings.TrimSpace(rawStatus))
		if trimmed != "" && !operations.ValidAuditStatus(trimmed) {
			return "", nil, ErrInvalidInput
		}
		statusFilter = trimmed
	}
	page, err := auditReader.Audit(ctx, actor, operations.AuditQuery{
		Status: statusFilter,
		Page:   1,
		Limit:  limit,
	})
	if err != nil {
		return "", nil, err
	}
	text = fmt.Sprintf("تم جلب %d من أصل %d سجل تدقيق (التصفية: %s).", len(page.Items), page.Total, defaultIfEmpty(string(statusFilter), "الكل"))
	toolData = page

	return text, toolData, nil
}

// AIUsageSummary keeps the original deterministic ai.usage.summary handler.
func (s *Service) copilotToolAIUsageSummary(ctx context.Context, input ai.AdminCopilotInput, now time.Time) (string, any, error) {
	var (
		text     string
		toolData any
	)
	if len(input.Params) > 0 {
		return "", nil, ErrInvalidInput
	}
	summary, err := s.repo.UsageSummary(ctx, now)
	if err != nil {
		return "", nil, err
	}
	text = fmt.Sprintf(
		"استهلاك اليوم: %d طلب، %d توكن | آخر 24 ساعة: %d طلب، كاش=%d، بديل=%d، أخطاء=%d.",
		summary.Today.RequestCount, summary.Today.TotalTokens,
		summary.Last24h, summary.CacheHit24h, summary.Fallback24h, summary.Error24h,
	)
	toolData = summary

	return text, toolData, nil
}

// AIProvidersHealth keeps the original deterministic ai.providers.health handler.
func (s *Service) copilotToolAIProvidersHealth(ctx context.Context, input ai.AdminCopilotInput, now time.Time) (string, any, error) {
	var (
		text     string
		toolData any
	)
	if len(input.Params) > 0 {
		return "", nil, ErrInvalidInput
	}
	settings, err := s.repo.ListProviderSettings(ctx)
	if err != nil {
		return "", nil, err
	}
	rows := make([]map[string]any, 0, len(settings))
	openCount := 0
	for _, item := range settings {
		isOpen := item.Health.OpenUntil != nil && item.Health.OpenUntil.After(now)
		if isOpen {
			openCount++
		}
		rows = append(rows, map[string]any{
			"provider":            item.Provider,
			"enabled":             item.Enabled,
			"model":               item.Model,
			"priority":            item.Priority,
			"secretConfigured":    s.providerConfigured(ctx, item.Provider),
			"consecutiveFailures": item.Health.ConsecutiveFailures,
			"circuitOpen":         isOpen,
			"lastError":           item.Health.LastError,
		})
	}
	text = fmt.Sprintf("المزودون المسجلون: %d | قواطع الدوائر المفتوحة حاليًا: %d.", len(rows), openCount)
	toolData = map[string]any{"providers": rows, "openCircuitCount": openCount}

	return text, toolData, nil
}

// AIQuotasSummary keeps the original deterministic ai.quotas.summary handler.
func (s *Service) copilotToolAIQuotasSummary(ctx context.Context, input ai.AdminCopilotInput) (string, any, error) {
	var (
		text     string
		toolData any
	)
	if len(input.Params) > 0 {
		return "", nil, ErrInvalidInput
	}
	quotas, err := s.repo.ListSchoolQuotas(ctx, 1, 100)
	if err != nil {
		return "", nil, err
	}
	truncated := len(quotas) > 100
	if truncated {
		quotas = quotas[:100]
	}
	nearLimit := 0
	for _, q := range quotas {
		if q.TokenLimit > 0 && q.TokensUsed*100 >= q.TokenLimit*80 {
			nearLimit++
		}
	}
	if truncated {
		text = fmt.Sprintf("مدارس بحصص AI: أكثر من 100 (الفحص مقيد بأحدث 100) | مدارس تجاوزت 80%% من حصة التوكنز ضمن المفحوص: %d.", nearLimit)
	} else {
		text = fmt.Sprintf("إجمالي المدارس بحصص AI: %d | مدارس تجاوزت 80%% من حصة التوكنز: %d.", len(quotas), nearLimit)
	}
	toolData = map[string]any{"totalSchools": len(quotas), "truncated": truncated, "nearLimitCount": nearLimit, "quotas": quotas}

	return text, toolData, nil
}

// AICircuitBreakersDryRun keeps the original deterministic ai.circuit_breakers.dry_run_reset handler.
func (s *Service) copilotToolAICircuitBreakersDryRun(ctx context.Context, input ai.AdminCopilotInput, now time.Time) (string, any, error) {
	var (
		text     string
		toolData any
	)
	if len(input.Params) > 0 {
		return "", nil, ErrInvalidInput
	}
	settings, err := s.repo.ListProviderSettings(ctx)
	if err != nil {
		return "", nil, err
	}
	affected := make([]map[string]any, 0)
	for _, item := range settings {
		isOpen := item.Health.OpenUntil != nil && item.Health.OpenUntil.After(now)
		if isOpen || item.Health.ConsecutiveFailures > 0 {
			affected = append(affected, map[string]any{
				"provider":            item.Provider,
				"consecutiveFailures": item.Health.ConsecutiveFailures,
				"circuitOpen":         isOpen,
			})
		}
	}
	text = fmt.Sprintf(
		"معاينة Dry-Run (دون تعديل): تنفيذ إعادة الضبط سيعيد تصفير جميع المزودين المسجلين (%d مزود، منهم %d بحالة فشل أو قاطع مفتوح) عبر مسار التنفيذ المخصص.",
		len(settings), len(affected),
	)
	toolData = map[string]any{
		"dryRun":                  true,
		"mutatesState":            false,
		"requiresExplicitExecute": true,
		"resetsAllProviders":      true,
		"allProvidersCount":       len(settings),
		"affectedCount":           len(affected),
		"openOrFailingProviders":  affected,
		"affectedProviders":       affected,
		"effects":                 "سيتم تصفير consecutive_failures وopen_until وlast_error لجميع المزودين المسجلين",
		"approvalAvailable":       false,
		"executeEndpoint":         "/api/v1/ai/admin/circuit-breakers/reset",
	}

	return text, toolData, nil
}

// OpsObservabilitySnapshot keeps the original deterministic ops.observability.snapshot handler.
func (s *Service) copilotToolOpsObservabilitySnapshot(ctx context.Context, actor identity.User, input ai.AdminCopilotInput) (string, any, error) {
	var (
		text     string
		toolData any
	)
	if len(input.Params) > 0 {
		return "", nil, ErrInvalidInput
	}
	obsReader, ok := s.operations.(OperationsObservabilityReader)
	if !ok {
		return "", nil, ErrForbidden
	}
	snap, err := obsReader.Observability(ctx, actor)
	if err != nil {
		return "", nil, err
	}
	text = fmt.Sprintf(
		"وقت التشغيل: %dث | الطلبات=%d | 5xx=%d (%.2f%%) | P95=%.2fms | P99=%.2fms | Goroutines=%d | الذاكرة=%.2fMB.",
		snap.UptimeSeconds, snap.HTTP.TotalRequests, snap.HTTP.Status5xx, snap.HTTP.ErrorRatePercent,
		snap.HTTP.P95MS, snap.HTTP.P99MS, snap.Runtime.Goroutines, snap.Runtime.AllocMB,
	)
	toolData = map[string]any{
		"uptimeSeconds":     snap.UptimeSeconds,
		"totalRequests":     snap.HTTP.TotalRequests,
		"inFlight":          snap.HTTP.InFlight,
		"status5xx":         snap.HTTP.Status5xx,
		"errorRatePercent":  snap.HTTP.ErrorRatePercent,
		"p95Ms":             snap.HTTP.P95MS,
		"p99Ms":             snap.HTTP.P99MS,
		"goroutines":        snap.Runtime.Goroutines,
		"allocMb":           snap.Runtime.AllocMB,
		"recentErrorsCount": len(snap.HTTP.RecentErrors),
		"postgres":          snap.Dependencies.Postgres,
		"redis":             snap.Dependencies.Redis,
	}

	return text, toolData, nil
}

// OpsIntegrationsStatus keeps the original deterministic ops.integrations.status handler.
func (s *Service) copilotToolOpsIntegrationsStatus(ctx context.Context, actor identity.User, input ai.AdminCopilotInput) (string, any, error) {
	var (
		text     string
		toolData any
	)
	if len(input.Params) > 0 {
		return "", nil, ErrInvalidInput
	}
	intReader, ok := s.operations.(OperationsIntegrationsReader)
	if !ok {
		return "", nil, ErrForbidden
	}
	state, err := intReader.GetIntegrations(ctx, actor)
	if err != nil {
		return "", nil, err
	}
	configuredCount := 0
	for _, rt := range state.RuntimeStatus {
		if rt.Configured {
			configuredCount++
		}
	}
	text = fmt.Sprintf(
		"مراجعة التكاملات #%d: المهيأة برمجيًا=%d من أصل %d تكاملًا.",
		state.Revision, configuredCount, len(state.RuntimeStatus),
	)
	toolData = map[string]any{
		"revision":        state.Revision,
		"runtimeCount":    len(state.RuntimeStatus),
		"configuredCount": configuredCount,
		"runtimeStatus":   state.RuntimeStatus,
	}

	return text, toolData, nil
}

// AIInteractionsRecentErrors keeps the original deterministic ai.interactions.recent_errors handler.
func (s *Service) copilotToolAIInteractionsRecentErrors(ctx context.Context, input ai.AdminCopilotInput) (string, any, error) {
	var (
		text     string
		toolData any
	)
	if len(input.Params) > 0 {
		return "", nil, ErrInvalidInput
	}
	page, err := s.repo.ListInteractions(ctx, 1, 50)
	if err != nil {
		return "", nil, err
	}
	issues := make([]map[string]any, 0, 20)
	for _, item := range page.Items {
		if item.Status != ai.InteractionError && item.Status != ai.InteractionFallback {
			continue
		}
		issues = append(issues, map[string]any{
			"id":            item.ID,
			"capability":    item.Capability,
			"provider":      item.Provider,
			"model":         item.Model,
			"status":        item.Status,
			"errorCategory": item.ErrorCategory,
			"latencyMs":     item.LatencyMS,
			"createdAt":     item.CreatedAt,
		})
		if len(issues) >= 20 {
			break
		}
	}
	text = fmt.Sprintf("فحص آخر %d تفاعلًا: تم رصد %d حالة خطأ أو Fallback.", len(page.Items), len(issues))
	toolData = map[string]any{
		"totalChecked": len(page.Items),
		"issueCount":   len(issues),
		"items":        issues,
	}
	return text, toolData, nil
}

func (s *Service) runCopilotTool(ctx context.Context, actor identity.User, input ai.AdminCopilotInput, name string, ops operations.Readiness, now time.Time) (string, any, error) {
	switch name {
	case "ops.readiness":
		return s.copilotToolOpsReadiness(input, ops)
	case "ops.audit.recent":
		return s.copilotToolOpsAuditRecent(ctx, actor, input)
	case "ai.usage.summary":
		return s.copilotToolAIUsageSummary(ctx, input, now)
	case "ai.providers.health":
		return s.copilotToolAIProvidersHealth(ctx, input, now)
	case "ai.quotas.summary":
		return s.copilotToolAIQuotasSummary(ctx, input)
	case "ai.circuit_breakers.dry_run_reset":
		return s.copilotToolAICircuitBreakersDryRun(ctx, input, now)
	case "ops.observability.snapshot":
		return s.copilotToolOpsObservabilitySnapshot(ctx, actor, input)
	case "ops.integrations.status":
		return s.copilotToolOpsIntegrationsStatus(ctx, actor, input)
	case "ai.interactions.recent_errors":
		return s.copilotToolAIInteractionsRecentErrors(ctx, input)
	}
	return "", nil, nil
}
