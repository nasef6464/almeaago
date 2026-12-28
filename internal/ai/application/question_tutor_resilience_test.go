package application

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

type blockingDirectProvider struct {
	*providerStub
	entered, release chan struct{}
	once             sync.Once
}

func (p *blockingDirectProvider) Call(ctx context.Context, setting ai.ProviderSetting, prompt string) (ai.ProviderCallResult, error) {
	p.once.Do(func() { close(p.entered) })
	select {
	case <-p.release:
	case <-ctx.Done():
		return ai.ProviderCallResult{}, ctx.Err()
	}
	return p.providerStub.Call(ctx, setting, prompt)
}
func TestQuestionAssistDirectConcurrentRequestsShareOnlyEphemeralFlight(t *testing.T) {
	repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "fake"}}}
	provider := &blockingDirectProvider{
		providerStub: &providerStub{configured: map[ai.Provider]bool{ai.ProviderGemini: true}, results: map[ai.Provider]ai.ProviderCallResult{ai.ProviderGemini: {Text: "fake"}}},
		entered:      make(chan struct{}), release: make(chan struct{}),
	}
	svc := NewService(repo, nil, nil, provider, Config{GlobalDailyLimit: 10, UserDailyLimit: 10})
	input := ai.QuestionAssistInput{QuestionText: "مسألة نصية", HelpLevel: ai.HelpHint}
	lead := make(chan flightOutcome, 1)
	go func() {
		out, e := svc.QuestionAssist(context.Background(), student(), input)
		lead <- flightOutcome{out: out, err: e}
	}()
	select {
	case <-provider.entered:
	case <-time.After(5 * time.Second):
		t.Fatal("provider did not enter")
	}
	waiter := newObservingContext()
	follow := make(chan flightOutcome, 1)
	withBoard := input
	withBoard.BoardMode = "storyboard_v1"
	go func() {
		out, e := svc.QuestionAssist(waiter, student(), withBoard)
		follow <- flightOutcome{out: out, err: e}
	}()
	waitForFlightWaiters(t, []*observingContext{waiter})
	close(provider.release)
	a, b := <-lead, <-follow
	if a.err != nil || b.err != nil || a.out.Text != "fake" || b.out.Text != "fake" || a.out.Storyboard != nil || b.out.Storyboard == nil {
		t.Fatalf("unexpected shared result and independent boards: %+v %+v", a, b)
	}
	if len(provider.calls) != 1 || repo.dailyGlobal.RequestCount != 1 || len(repo.cache) != 0 || flightCount(svc) != 0 {
		t.Fatalf("flight persisted or duplicate charged: calls=%d budget=%d cache=%d flights=%d", len(provider.calls), repo.dailyGlobal.RequestCount, len(repo.cache), flightCount(svc))
	}
	// A later request cannot reuse a private persisted response.
	if _, e := svc.QuestionAssist(context.Background(), student(), input); e != nil {
		t.Fatal(e)
	}
	if len(provider.calls) != 2 || len(repo.cache) != 0 {
		t.Fatal("direct result was persisted")
	}
}

type cacheFailureRepo struct {
	*repoStub
	calls, failOn int
}

func (r *cacheFailureRepo) CacheEntry(ctx context.Context, key string, now time.Time) (ai.CacheEntry, error) {
	r.calls++
	if r.calls == r.failOn {
		return ai.CacheEntry{}, errors.New("synthetic cache unavailable")
	}
	return r.repoStub.CacheEntry(ctx, key, now)
}
func TestQuestionAssistOwnedCacheReadFailureUsesNonbillableFallback(t *testing.T) {
	for _, n := range []int{1, 2} {
		t.Run(string(rune('0'+n)), func(t *testing.T) {
			base := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true, Model: "fake"}}}
			repo := &cacheFailureRepo{repoStub: base, failOn: n}
			p := &providerStub{configured: map[ai.Provider]bool{ai.ProviderGemini: true}, results: map[ai.Provider]ai.ProviderCallResult{ai.ProviderGemini: {Text: "fake"}}}
			svc := NewService(repo, &learningStub{card: reviewCard()}, &questionStub{row: reviewQuestion()}, p, Config{})
			out, e := svc.QuestionAssist(context.Background(), student(), ai.QuestionAssistInput{ReviewCardID: reviewCard().ID, HelpLevel: ai.HelpHint, BoardMode: "storyboard_v1"})
			if e != nil || !out.UsedFallback || out.Storyboard == nil || len(p.calls) != 0 || base.dailyGlobal.RequestCount != 0 {
				t.Fatalf("unsafe fallback: %+v err=%v calls=%d budget=%d", out, e, len(p.calls), base.dailyGlobal.RequestCount)
			}
			if len(base.interactions) != 1 || base.interactions[0].ErrorCategory != "cache_unavailable" || base.interactions[0].Metadata["billable"] != false {
				t.Fatalf("missing nonbillable audit: %+v", base.interactions)
			}
		})
	}
}
