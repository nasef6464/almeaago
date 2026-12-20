package application

import (
	"context"
	"strings"
	"testing"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

func TestProviderChainRespectsTotalTimeout(t *testing.T) {
	repo := &repoStub{settings: []ai.ProviderSetting{
		{Provider: ai.ProviderGemini, Enabled: true},
		{Provider: ai.ProviderOpenAI, Enabled: true},
	}}
	providers := &providerStub{
		configured: map[ai.Provider]bool{ai.ProviderGemini: true, ai.ProviderOpenAI: true},
		results:    map[ai.Provider]ai.ProviderCallResult{},
		errors:     map[ai.Provider]error{},
		delays: map[ai.Provider]time.Duration{
			ai.ProviderGemini: 500 * time.Millisecond,
			ai.ProviderOpenAI: 500 * time.Millisecond,
		},
	}
	service := &Service{
		repo:      repo,
		providers: providers,
		cfg:       Config{ProviderChainTimeout: 80 * time.Millisecond},
		now:       time.Now,
	}
	started := time.Now()
	_, err := service.callProviderChain(context.Background(), "prompt")
	if err == nil {
		t.Fatal("expected timeout failure")
	}
	if elapsed := time.Since(started); elapsed > 450*time.Millisecond {
		t.Fatalf("chain exceeded its total budget: %s", elapsed)
	}
	if len(providers.calls) != 1 || providers.calls[0] != ai.ProviderGemini {
		t.Fatalf("the second provider must not run after the deadline: %v", providers.calls)
	}
	if !strings.Contains(err.Error(), "provider_chain_failed") {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(repo.failureContextErrors) != 1 || repo.failureContextErrors[0] != nil {
		t.Fatalf("circuit-breaker failure must be recorded with a non-canceled context: %v", repo.failureContextErrors)
	}
}
