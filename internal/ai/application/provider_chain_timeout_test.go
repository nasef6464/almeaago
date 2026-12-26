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

type cancelOnSuccessProviderStub struct {
	cancel context.CancelFunc
}

func (p *cancelOnSuccessProviderStub) SecretConfigured(ai.Provider) bool { return true }

func (p *cancelOnSuccessProviderStub) Call(context.Context, ai.ProviderSetting, string) (ai.ProviderCallResult, error) {
	if p.cancel != nil {
		p.cancel()
	}
	return ai.ProviderCallResult{Text: "ok", Model: "test-model"}, nil
}

func (p *cancelOnSuccessProviderStub) CallMultimodal(context.Context, ai.ProviderSetting, string, *ai.ChatImageData, bool) (ai.ProviderCallResult, error) {
	return ai.ProviderCallResult{Text: "ok", Model: "test-model"}, nil
}

func TestProviderChainRecordsSuccessWithNonCanceledContext(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	repo := &repoStub{settings: []ai.ProviderSetting{
		{Provider: ai.ProviderGemini, Enabled: true, Health: ai.ProviderHealth{ConsecutiveFailures: 2}},
	}}
	service := &Service{
		repo:      repo,
		providers: &cancelOnSuccessProviderStub{cancel: cancel},
		cfg:       Config{ProviderChainTimeout: 5 * time.Second},
		now:       time.Now,
	}
	resp, err := service.callProviderChain(ctx, "prompt")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if resp.Text != "ok" {
		t.Fatalf("unexpected response: %#v", resp)
	}
	if len(repo.successContextErrors) != 1 || repo.successContextErrors[0] != nil {
		t.Fatalf("circuit-breaker recovery must be recorded with a non-canceled context: %v", repo.successContextErrors)
	}
}
