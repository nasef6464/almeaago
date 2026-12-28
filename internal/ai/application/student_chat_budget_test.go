package application

import (
	"context"
	"testing"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

func TestStudentChatWithoutDurableBudgetNeverDispatches(t *testing.T) {
	for _, user := range []string{"", "student-1"} {
		t.Run(user, func(t *testing.T) {
			repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true}}}
			provider := &providerStub{
				configured: map[ai.Provider]bool{ai.ProviderGemini: true},
				results:    map[ai.Provider]ai.ProviderCallResult{ai.ProviderGemini: {Text: "External reply"}},
			}
			svc := NewService(struct{ Repository }{repo}, nil, nil, provider, Config{GlobalDailyLimit: 1, UserDailyLimit: 1})
			result, err := svc.StudentChat(context.Background(), user, ai.StudentChatInput{Message: "رياضيات"})
			if err != nil || !result.UsedFallback || len(provider.calls) != 0 {
				t.Fatalf("without durable reservation should use offline fallback: result=%+v err=%v provider calls=%d", result, err, len(provider.calls))
			}
			if len(repo.interactions) != 1 || repo.interactions[0].Metadata["billable"] != false {
				t.Fatalf("offline fallback must not consume AI budget: %+v", repo.interactions)
			}
		})
	}
}
