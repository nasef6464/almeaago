package application

import (
	"context"
	"errors"
	"testing"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

type opsAuditStub struct {
	operationsStub
	auditPage operations.AuditPage
	lastQuery operations.AuditQuery
}

func (o *opsAuditStub) Audit(_ context.Context, _ identity.User, query operations.AuditQuery) (operations.AuditPage, error) {
	o.lastQuery = query
	return o.auditPage, nil
}

func (o *opsAuditStub) Observability(_ context.Context, _ identity.User) (operations.ObservabilitySnapshot, error) {
	return operations.ObservabilitySnapshot{
		UptimeSeconds: 120,
		Dependencies:  o.readiness.Dependencies,
	}, nil
}

func (o *opsAuditStub) GetIntegrations(_ context.Context, _ identity.User) (operations.PlatformIntegrationState, error) {
	return operations.PlatformIntegrationState{
		Revision: 3,
		RuntimeStatus: map[string]operations.IntegrationRuntimeStatus{
			"r2": {Configured: true, Detail: "Cloudflare R2"},
		},
	}, nil
}

func TestAdminCopilotToolsCatalogAndDeterministicExecution(t *testing.T) {
	future := time.Now().Add(10 * time.Minute)
	repo := &repoStub{
		settings: []ai.ProviderSetting{
			{
				Provider: ai.ProviderGemini,
				Enabled:  true,
				Model:    "gemini-2.5-flash",
				Priority: 10,
				Health: ai.ProviderHealth{
					ConsecutiveFailures: 2,
					OpenUntil:           &future,
					LastError:           "timeout",
				},
			},
			{
				Provider: ai.ProviderOpenAI,
				Enabled:  false,
				Model:    "gpt-4o-mini",
				Priority: 20,
			},
		},
	}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderGemini: true},
		results:    map[ai.Provider]ai.ProviderCallResult{},
		errors:     map[ai.Provider]error{},
	}
	ops := &opsAuditStub{
		operationsStub: operationsStub{
			readiness: operations.Readiness{
				Status:             "ready_with_notes",
				Dependencies:       operations.DependencyHealth{Postgres: true, Redis: true},
				Counts:             operations.OperationalCounts{NotificationFailed: 2, AuditFailed24h: 1},
				BackupRestoreProof: "external_proof_required",
			},
		},
		auditPage: operations.AuditPage{
			Items: []operations.AuditRecord{{ID: "aud-1", Action: "ai.test", Status: operations.AuditFailed}},
			Total: 1, Page: 1, Limit: 10,
		},
	}
	service := NewServiceWithOperations(repo, &learningStub{}, &questionStub{}, providers, ops, Config{})

	// Non-admin cannot list tools
	if _, err := service.AdminCopilotTools(context.Background(), identity.User{ID: "stu-1", Roles: []identity.Role{identity.RoleStudent}}); err != ErrForbidden {
		t.Fatalf("expected ErrForbidden for student, got %v", err)
	}

	tools, err := service.AdminCopilotTools(context.Background(), admin())
	if err != nil || len(tools) != 9 {
		t.Fatalf("expected 9 copilot tools, got len=%d err=%v", len(tools), err)
	}

	// Deterministic read tool: ops.audit.recent with zero LLM calls
	auditRes, err := service.AdminCopilot(context.Background(), admin(), ai.AdminCopilotInput{
		Tool:   "ops.audit.recent",
		Params: map[string]any{"status": "failed", "limit": float64(5)},
	})
	if err != nil {
		t.Fatalf("ops.audit.recent failed: %v", err)
	}
	if auditRes.Provider != ai.ProviderNone || auditRes.Model != "deterministic-tool" || auditRes.Mode != "read" {
		t.Fatalf("unexpected deterministic result: %#v", auditRes)
	}
	if ops.lastQuery.Status != operations.AuditFailed || ops.lastQuery.Limit != 5 {
		t.Fatalf("expected status=failed limit=5, got %#v", ops.lastQuery)
	}

	// Dry-run tool: previews open circuits without mutating state
	dryRes, err := service.AdminCopilot(context.Background(), admin(), ai.AdminCopilotInput{
		Tool: "ai.circuit_breakers.dry_run_reset",
	})
	if err != nil {
		t.Fatalf("dry_run_reset failed: %v", err)
	}
	if !dryRes.DryRun || dryRes.Mode != "dry_run" {
		t.Fatalf("expected dryRun=true mode=dry_run, got %#v", dryRes)
	}
	dataMap, ok := dryRes.ToolData.(map[string]any)
	if !ok || dataMap["mutatesState"] != false || dataMap["affectedCount"] != 1 ||
		dataMap["allProvidersCount"] != 2 || dataMap["resetsAllProviders"] != true || dataMap["approvalAvailable"] != false {
		t.Fatalf("expected non-mutating preview of 1 affected / 2 total providers, got %#v", dryRes.ToolData)
	}

	// Strict param allowlist validation
	invalidCases := []ai.AdminCopilotInput{
		{Tool: "ops.audit.recent", Params: map[string]any{"unknown": "x"}},
		{Tool: "ops.audit.recent", Params: map[string]any{"limit": 5.5}},
		{Tool: "ops.audit.recent", Params: map[string]any{"limit": float64(25)}},
		{Tool: "ops.audit.recent", Params: map[string]any{"limit": "5"}},
		{Tool: "ops.audit.recent", Params: map[string]any{"status": 123}},
		{Tool: "ops.readiness", Params: map[string]any{"extra": true}},
		{Tool: "ops.observability.snapshot", Params: map[string]any{"extra": true}},
		{Tool: "ops.integrations.status", Params: map[string]any{"extra": true}},
		{Tool: "ai.interactions.recent_errors", Params: map[string]any{"extra": true}},
		{Tool: "ai.circuit_breakers.dry_run_reset", Params: map[string]any{"provider": "gemini"}},
	}
	for _, tc := range invalidCases {
		if _, err := service.AdminCopilot(context.Background(), admin(), tc); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected ErrInvalidInput for %#v, got %v", tc, err)
		}
	}

	for _, toolName := range []string{"ops.observability.snapshot", "ops.integrations.status", "ai.interactions.recent_errors"} {
		res, err := service.AdminCopilot(context.Background(), admin(), ai.AdminCopilotInput{Tool: toolName})
		if err != nil {
			t.Fatalf("expected %s to succeed, got %v", toolName, err)
		}
		if res.Provider != ai.ProviderNone || res.Model != "deterministic-tool" {
			t.Fatalf("unexpected deterministic result for %s: %#v", toolName, res)
		}
	}

	// Unknown tool rejected with ErrInvalidInput
	if _, err := service.AdminCopilot(context.Background(), admin(), ai.AdminCopilotInput{Tool: "shell.exec"}); err != ErrInvalidInput {
		t.Fatalf("expected ErrInvalidInput for unknown tool, got %v", err)
	}

	if len(providers.prompts) != 0 {
		t.Fatalf("expected 0 LLM calls for deterministic tools, got %d", len(providers.prompts))
	}
	if len(repo.interactions) != 5 || repo.interactions[0].Metadata["billable"] != false {
		t.Fatalf("expected 5 non-billable audit interactions, got %#v", repo.interactions)
	}

	// Audit insert failure must fail closed
	auditErr := errors.New("audit insert failed")
	repo.insertErr = auditErr
	if _, err := service.AdminCopilot(context.Background(), admin(), ai.AdminCopilotInput{Tool: "ops.readiness"}); !errors.Is(err, auditErr) {
		t.Fatalf("expected fail-closed audit error, got %v", err)
	}
}
