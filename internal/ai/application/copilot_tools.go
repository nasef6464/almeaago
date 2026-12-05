package application

import (
	"context"
	"fmt"
	"strings"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

// OperationsAuditReader is an optional read-only extension of OperationsReader
// allowing AdminCopilot's deterministic audit tool to inspect bounded audit entries.
type OperationsAuditReader interface {
	Audit(context.Context, identity.User, operations.AuditQuery) (operations.AuditPage, error)
}

// OperationsObservabilityReader is an optional read-only extension of OperationsReader
// allowing AdminCopilot to read the redacted HTTP/runtime observability snapshot.
type OperationsObservabilityReader interface {
	Observability(context.Context, identity.User) (operations.ObservabilitySnapshot, error)
}

// OperationsIntegrationsReader is an optional read-only extension of OperationsReader
// allowing AdminCopilot to read non-secret platform integration statuses.
type OperationsIntegrationsReader interface {
	GetIntegrations(context.Context, identity.User) (operations.PlatformIntegrationState, error)
}

var adminCopilotToolCatalog = []ai.AdminCopilotToolSpec{
	{
		Name:             "ops.readiness",
		Mode:             "read",
		Title:            "جاهزية التشغيل والتكاملات",
		Description:      "فحص حالة Postgres وRedis والتكاملات وعدادات الأعطال دون استهلاك AI.",
		RequiresApproval: false,
		ZeroAICost:       true,
	},
	{
		Name:             "ops.audit.recent",
		Mode:             "read",
		Title:            "سجل التدقيق التشغيلي",
		Description:      "قراءة آخر أحداث التدقيق (الكل أو الفاشلة/المحجوبة) بحد أقصى 20 سجلًا.",
		RequiresApproval: false,
		ZeroAICost:       true,
	},
	{
		Name:             "ai.usage.summary",
		Mode:             "read",
		Title:            "استهلاك وميزانية الذكاء الاصطناعي",
		Description:      "ملخص الطلبات والتوكنز والكاش والأخطاء خلال اليوم وآخر 24 ساعة.",
		RequiresApproval: false,
		ZeroAICost:       true,
	},
	{
		Name:             "ai.providers.health",
		Mode:             "read",
		Title:            "صحة مزودي الذكاء الاصطناعي",
		Description:      "حالة التفعيل والمفاتيح وقواطع الدوائر للمزودين دون كشف أي أسرار.",
		RequiresApproval: false,
		ZeroAICost:       true,
	},
	{
		Name:             "ai.quotas.summary",
		Mode:             "read",
		Title:            "حصص المدارس للذكاء الاصطناعي",
		Description:      "ملخص استهلاك حصص المدارس والمدارس القريبة من الحد الأقصى.",
		RequiresApproval: false,
		ZeroAICost:       true,
	},
	{
		Name:             "ops.observability.snapshot",
		Mode:             "read",
		Title:            "لقطة الأداء والأعطال الحية",
		Description:      "قراءة مؤشرات HTTP وP95/P99 وأخطاء 5xx المنقحة والذاكرة بتكلفة AI = صفر.",
		RequiresApproval: false,
		ZeroAICost:       true,
	},
	{
		Name:             "ops.integrations.status",
		Mode:             "read",
		Title:            "حالة التكاملات الخارجية",
		Description:      "عرض حالة التهيئة والتفعيل للتكاملات (R2/Tap/Email/AI/OAuth) دون كشف أي أسرار.",
		RequiresApproval: false,
		ZeroAICost:       true,
	},
	{
		Name:             "ai.interactions.recent_errors",
		Mode:             "read",
		Title:            "أخطاء وتعثرات الذكاء الاصطناعي الأخيرة",
		Description:      "قراءة آخر حالات الخطأ أو التراجع (Fallback) في سجل تفاعلات AI دون نصوص الطلاب.",
		RequiresApproval: false,
		ZeroAICost:       true,
	},
	{
		Name:             "ai.circuit_breakers.dry_run_reset",
		Mode:             "dry_run",
		Title:            "معاينة إعادة ضبط قواطع الدوائر",
		Description:      "معاينة المزودين المتأثرين بإعادة ضبط قواطع الدوائر دون تنفيذ فعلي.",
		RequiresApproval: true,
		ZeroAICost:       true,
	},
}

func findCopilotTool(name string) (ai.AdminCopilotToolSpec, bool) {
	for _, spec := range adminCopilotToolCatalog {
		if spec.Name == name {
			return spec, true
		}
	}
	return ai.AdminCopilotToolSpec{}, false
}

// AdminCopilotTools returns the bounded allowlisted tool catalog for platform admins.
func (s *Service) AdminCopilotTools(_ context.Context, actor identity.User) ([]ai.AdminCopilotToolSpec, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, ErrForbidden
	}
	out := make([]ai.AdminCopilotToolSpec, len(adminCopilotToolCatalog))
	copy(out, adminCopilotToolCatalog)
	return out, nil
}

func (s *Service) executeCopilotTool(
	ctx context.Context,
	actor identity.User,
	input ai.AdminCopilotInput,
	spec ai.AdminCopilotToolSpec,
	readiness ai.AdminReadiness,
	ops operations.Readiness,
) (ai.AdminCopilotResult, error) {
	now := s.now().UTC()
	var (
		text     string
		toolData any
	)

	switch spec.Name {
	case "ops.readiness":
		if len(input.Params) > 0 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
		text = fmt.Sprintf(
			"حالة التشغيل: %s | Postgres=%t | Redis=%t | فشل الإشعارات=%d | تدقيق فاشل(24س)=%d | تدقيق محجوب(24س)=%d | دليل النسخ=%s.",
			ops.Status, ops.Dependencies.Postgres, ops.Dependencies.Redis,
			ops.Counts.NotificationFailed, ops.Counts.AuditFailed24h, ops.Counts.AuditBlocked24h, ops.BackupRestoreProof,
		)
		toolData = ops

	case "ops.audit.recent":
		for k := range input.Params {
			if k != "limit" && k != "status" {
				return ai.AdminCopilotResult{}, ErrInvalidInput
			}
		}
		auditReader, ok := s.operations.(OperationsAuditReader)
		if !ok {
			return ai.AdminCopilotResult{}, ErrForbidden
		}
		limit := 10
		if rawLimitAny, exists := input.Params["limit"]; exists {
			rawLimit, ok := rawLimitAny.(float64)
			if !ok || rawLimit != float64(int(rawLimit)) || int(rawLimit) < 1 || int(rawLimit) > 20 {
				return ai.AdminCopilotResult{}, ErrInvalidInput
			}
			limit = int(rawLimit)
		}
		statusFilter := operations.AuditStatus("")
		if rawStatusAny, exists := input.Params["status"]; exists {
			rawStatus, ok := rawStatusAny.(string)
			if !ok {
				return ai.AdminCopilotResult{}, ErrInvalidInput
			}
			trimmed := operations.AuditStatus(strings.TrimSpace(rawStatus))
			if trimmed != "" && !operations.ValidAuditStatus(trimmed) {
				return ai.AdminCopilotResult{}, ErrInvalidInput
			}
			statusFilter = trimmed
		}
		page, err := auditReader.Audit(ctx, actor, operations.AuditQuery{
			Status: statusFilter,
			Page:   1,
			Limit:  limit,
		})
		if err != nil {
			return ai.AdminCopilotResult{}, err
		}
		text = fmt.Sprintf("تم جلب %d من أصل %d سجل تدقيق (التصفية: %s).", len(page.Items), page.Total, defaultIfEmpty(string(statusFilter), "الكل"))
		toolData = page

	case "ai.usage.summary":
		if len(input.Params) > 0 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
		summary, err := s.repo.UsageSummary(ctx, now)
		if err != nil {
			return ai.AdminCopilotResult{}, err
		}
		text = fmt.Sprintf(
			"استهلاك اليوم: %d طلب، %d توكن | آخر 24 ساعة: %d طلب، كاش=%d، بديل=%d، أخطاء=%d.",
			summary.Today.RequestCount, summary.Today.TotalTokens,
			summary.Last24h, summary.CacheHit24h, summary.Fallback24h, summary.Error24h,
		)
		toolData = summary

	case "ai.providers.health":
		if len(input.Params) > 0 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
		settings, err := s.repo.ListProviderSettings(ctx)
		if err != nil {
			return ai.AdminCopilotResult{}, err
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
				"secretConfigured":    s.providers != nil && s.providers.SecretConfigured(item.Provider),
				"consecutiveFailures": item.Health.ConsecutiveFailures,
				"circuitOpen":         isOpen,
				"lastError":           item.Health.LastError,
			})
		}
		text = fmt.Sprintf("المزودون المسجلون: %d | قواطع الدوائر المفتوحة حاليًا: %d.", len(rows), openCount)
		toolData = map[string]any{"providers": rows, "openCircuitCount": openCount}

	case "ai.quotas.summary":
		if len(input.Params) > 0 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
		quotas, err := s.repo.ListSchoolQuotas(ctx)
		if err != nil {
			return ai.AdminCopilotResult{}, err
		}
		nearLimit := 0
		for _, q := range quotas {
			if q.TokenLimit > 0 && q.TokensUsed*100 >= q.TokenLimit*80 {
				nearLimit++
			}
		}
		text = fmt.Sprintf("إجمالي المدارس بحصص AI: %d | مدارس تجاوزت 80%% من حصة التوكنز: %d.", len(quotas), nearLimit)
		toolData = map[string]any{"totalSchools": len(quotas), "nearLimitCount": nearLimit, "quotas": quotas}

	case "ai.circuit_breakers.dry_run_reset":
		if len(input.Params) > 0 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
		settings, err := s.repo.ListProviderSettings(ctx)
		if err != nil {
			return ai.AdminCopilotResult{}, err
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

	case "ops.observability.snapshot":
		if len(input.Params) > 0 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
		obsReader, ok := s.operations.(OperationsObservabilityReader)
		if !ok {
			return ai.AdminCopilotResult{}, ErrForbidden
		}
		snap, err := obsReader.Observability(ctx, actor)
		if err != nil {
			return ai.AdminCopilotResult{}, err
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

	case "ops.integrations.status":
		if len(input.Params) > 0 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
		intReader, ok := s.operations.(OperationsIntegrationsReader)
		if !ok {
			return ai.AdminCopilotResult{}, ErrForbidden
		}
		state, err := intReader.GetIntegrations(ctx, actor)
		if err != nil {
			return ai.AdminCopilotResult{}, err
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

	case "ai.interactions.recent_errors":
		if len(input.Params) > 0 {
			return ai.AdminCopilotResult{}, ErrInvalidInput
		}
		page, err := s.repo.ListInteractions(ctx, 1, 50)
		if err != nil {
			return ai.AdminCopilotResult{}, err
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
	}

	out := ai.AdminCopilotResult{
		Text:          text,
		Provider:      ai.ProviderNone,
		Model:         "deterministic-tool",
		UsedFallback:  false,
		PromptVersion: PromptVersionAdminCopilot,
		Readiness:     readiness,
		Tool:          spec.Name,
		Mode:          spec.Mode,
		DryRun:        spec.Mode == "dry_run" || input.DryRun,
		ToolData:      toolData,
	}

	if err := s.repo.InsertInteraction(ctx, ai.Interaction{
		UserID:         actor.ID,
		Audience:       "admin",
		Endpoint:       "/ai/admin/copilot",
		Capability:     CapabilityAdminCopilot,
		Provider:       ai.ProviderNone,
		Model:          "deterministic-tool",
		Status:         ai.InteractionSuccess,
		UsedFallback:   false,
		PromptVersion:  PromptVersionAdminCopilot,
		ResponseLength: len([]rune(out.Text)),
		RetentionUntil: timePtr(now.Add(s.cfg.InteractionTTL)),
		Metadata: map[string]any{
			"billable": false,
			"tool":     spec.Name,
			"mode":     spec.Mode,
			"dryRun":   out.DryRun,
		},
	}); err != nil {
		return ai.AdminCopilotResult{}, err
	}
	return out, nil
}

func defaultIfEmpty(value, fallback string) string {
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	return value
}
