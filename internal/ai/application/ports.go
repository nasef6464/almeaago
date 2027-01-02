package application

import (
	"context"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

// The AI repository port is split by capability so a future consumer can depend
// on only the operations it uses. Repository remains the composite used by the
// existing service and keeps all current implementations compatible.

type ProviderSettingStore interface {
	ListProviderSettings(context.Context) ([]ai.ProviderSetting, error)
	ProviderSetting(context.Context, ai.Provider) (ai.ProviderSetting, error)
	UpdateProviderSetting(context.Context, string, ai.Provider, ai.ProviderSettingWrite) (ai.ProviderSetting, error)
	RecordProviderSuccess(context.Context, ai.Provider, time.Time) error
	RecordProviderFailure(context.Context, ai.Provider, string, *time.Time, time.Time) error
	ResetCircuitBreakers(context.Context, string) ([]ai.ProviderSetting, error)
}

type ResponseCacheStore interface {
	CacheEntry(context.Context, string, time.Time) (ai.CacheEntry, error)
	PutCacheEntry(context.Context, ai.CacheEntry) error
}

type InteractionStore interface {
	InsertInteraction(context.Context, ai.Interaction) error
	ListInteractions(context.Context, int, int) (ai.InteractionPage, error)
}

type UsageStore interface {
	CountQuestionAssistSince(context.Context, string, time.Time) (int, error)
	DailyUsage(context.Context, time.Time, string, string) (ai.DailyUsage, error)
	UsageSummary(context.Context, time.Time) (ai.UsageSummary, error)
}

type SchoolQuotaStore interface {
	ListSchoolQuotas(context.Context, int, int) ([]ai.SchoolQuota, error)
	ResetSchoolQuota(context.Context, string, string) (ai.SchoolQuota, error)
	UpdateSchoolQuota(context.Context, string, string, ai.SchoolQuotaWrite) (ai.SchoolQuota, error)
}

type Repository interface {
	ProviderSettingStore
	ResponseCacheStore
	InteractionStore
	UsageStore
	SchoolQuotaStore
}
