package application

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

var (
	ErrForbidden        = errors.New("notification operation forbidden")
	ErrInvalidInput     = errors.New("invalid notification request")
	ErrAudienceTooLarge = errors.New("notification audience too large")
	ErrNotFound         = communication.ErrNotFound
	ErrConflict         = communication.ErrConflict
)

const (
	MaxCampaignRecipients    = 10000
	campaignAudiencePageSize = 500
	previewTokenTTL          = 15 * time.Minute
)

type AudienceResolver interface {
	CountNotificationAudience(context.Context, []string, []identity.Role) (int, error)
	ResolveNotificationAudiencePage(context.Context, []string, []identity.Role, string, int) ([]identity.NotificationRecipient, error)
}

type Service struct {
	repo       Repository
	audience   AudienceResolver
	realtime   communication.InboxEventPublisher
	previewKey []byte
}

func defaultPreviewSigningKey() []byte {
	key := make([]byte, 32)
	_, _ = rand.Read(key)
	return key
}

func NewService(repo Repository, audience AudienceResolver) *Service {
	return &Service{repo: repo, audience: audience, previewKey: defaultPreviewSigningKey()}
}

func NewServiceWithRealtime(repo Repository, audience AudienceResolver, realtime communication.InboxEventPublisher) *Service {
	return &Service{repo: repo, audience: audience, realtime: realtime, previewKey: defaultPreviewSigningKey()}
}

// WithPreviewSigningKey binds preview confirmation tokens to a stable HMAC key across instances.
func (s *Service) WithPreviewSigningKey(secret string) *Service {
	if trimmed := strings.TrimSpace(secret); trimmed != "" {
		sum := sha256.Sum256([]byte("communication-preview:" + trimmed))
		s.previewKey = sum[:]
	}
	return s
}

func requireActor(actor identity.User) error {
	if strings.TrimSpace(actor.ID) == "" {
		return ErrForbidden
	}
	return nil
}

func requireAdmin(actor identity.User) error {
	if requireActor(actor) != nil || !actor.HasRole(identity.RoleAdmin) {
		return ErrForbidden
	}
	return nil
}

func normalizePage(page, limit, maxLimit int) (int, int, error) {
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		return 0, 0, ErrInvalidInput
	}
	if limit < 1 {
		limit = 20
	}
	if limit > maxLimit {
		limit = maxLimit
	}
	return page, limit, nil
}

// charLen counts characters, matching the database char_length checks.
// Byte counting would reject Arabic text well inside the stated limits.
func charLen(value string) int { return utf8.RuneCountInString(value) }
