package application

import (
	"context"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

// The communication repository port is split by capability so a future consumer
// can depend on only the operations it uses. Repository remains the composite
// used by the existing service and keeps all current implementations compatible.

type TemplateStore interface {
	ListTemplates(context.Context, int, int) (communication.TemplatePage, error)
	TemplateByKey(context.Context, string, bool) (communication.Template, error)
	UpsertTemplate(context.Context, string, communication.TemplateWrite) (communication.Template, error)
}

type MessageCampaignStore interface {
	CreateCampaign(context.Context, communication.CampaignCommand) (communication.CampaignResult, error)
}

type InboxStore interface {
	ListInbox(context.Context, string, int, int) (communication.DeliveryPage, error)
	UnreadCount(context.Context, string) (int, error)
	MarkRead(context.Context, string, string) (communication.Delivery, error)
	MarkAllRead(context.Context, string) (int64, error)
}

type DeliveryStore interface {
	ListDeliveries(context.Context, communication.DeliveryFilter) (communication.DeliveryPage, error)
}

type PreferenceStore interface {
	GetPreferences(context.Context, string) (communication.Preferences, error)
	PreferencesForUsers(context.Context, []string) (map[string]communication.Preferences, error)
	UpdatePreferences(context.Context, string, communication.PreferencesWrite) (communication.Preferences, error)
}

type Repository interface {
	TemplateStore
	MessageCampaignStore
	InboxStore
	DeliveryStore
	PreferenceStore
}
