package application

import (
	"context"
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
	text, toolData, err := s.runCopilotTool(ctx, actor, input, spec.Name, ops, now)
	if err != nil {
		return ai.AdminCopilotResult{}, err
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
