package application

import (
	"context"
	"errors"
	"testing"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

// Deliberately exposes only the legacy repository port, regardless of whether
// the underlying test double supports the new durable reservation contract.
type legacyAdminBudgetRepo struct{ Repository }

func TestAdminProviderCallsRequireDurableBudget(t *testing.T) {
	for _, tc := range []struct {
		name      string
		exhausted bool
	}{
		{"missing store", false}, {"exhausted", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "m", Priority: 10, MaxOutputTokens: 300}}}
			var exposed Repository = legacyAdminBudgetRepo{repo}
			wantErr := ErrUnavailable
			if tc.exhausted {
				repo.dailyGlobal.RequestCount = 1
				exposed, wantErr = repo, ai.ErrProviderBudget
			}
			p := &providerStub{configured: map[ai.Provider]bool{ai.ProviderGemini: true}, results: map[ai.Provider]ai.ProviderCallResult{ai.ProviderGemini: {Text: "fake response", Model: "m"}}}
			svc := NewServiceWithOperations(exposed, nil, nil, p, &operationsStub{readiness: operations.Readiness{Status: "ready"}}, Config{GlobalDailyLimit: 1, UserDailyLimit: 1})
			out, err := svc.AdminCopilot(context.Background(), admin(), ai.AdminCopilotInput{Message: "help"})
			if err != nil || !out.UsedFallback || len(p.calls) != 0 {
				t.Errorf("copilot must fail closed to offline fallback: result=%+v err=%v calls=%d", out, err, len(p.calls))
			}
			if _, err := svc.TestProvider(context.Background(), admin(), ai.ProviderGemini); !errors.Is(err, wantErr) {
				t.Errorf("manual probe must reject without durable budget: %v", err)
			}
			if len(p.calls) != 0 || len(repo.successes) != 0 || len(repo.failures) != 0 {
				t.Errorf("quota or unavailable store must not dispatch or mutate health: calls=%d success=%d failed=%d", len(p.calls), len(repo.successes), len(repo.failures))
			}
		})
	}
}
