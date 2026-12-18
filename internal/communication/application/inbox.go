package application

import (
	"context"
	"strings"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func (s *Service) Preferences(ctx context.Context, actor identity.User) (communication.Preferences, error) {
	if requireActor(actor) != nil {
		return communication.Preferences{}, ErrForbidden
	}
	return s.repo.GetPreferences(ctx, actor.ID)
}

func (s *Service) PreferencesForUser(ctx context.Context, userID string) (communication.Preferences, error) {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return communication.Preferences{}, ErrInvalidInput
	}
	return s.repo.GetPreferences(ctx, userID)
}

func (s *Service) UpdatePreferences(
	ctx context.Context,
	actor identity.User,
	write communication.PreferencesWrite,
) (communication.Preferences, error) {
	if requireActor(actor) != nil || !actor.HasRole(identity.RoleParent) {
		return communication.Preferences{}, ErrForbidden
	}
	if write.ExpectedRevision < 0 {
		return communication.Preferences{}, ErrInvalidInput
	}
	return s.repo.UpdatePreferences(ctx, actor.ID, write)
}

func (s *Service) Inbox(
	ctx context.Context,
	actor identity.User,
	page, limit int,
) (communication.DeliveryPage, error) {
	if requireActor(actor) != nil {
		return communication.DeliveryPage{}, ErrForbidden
	}
	page, limit, err := normalizePage(page, limit, 100)
	if err != nil {
		return communication.DeliveryPage{}, err
	}
	return s.repo.ListInbox(ctx, actor.ID, page, limit)
}

func (s *Service) UnreadCount(ctx context.Context, actor identity.User) (int, error) {
	if requireActor(actor) != nil {
		return 0, ErrForbidden
	}
	return s.repo.UnreadCount(ctx, actor.ID)
}

func (s *Service) MarkRead(
	ctx context.Context,
	actor identity.User,
	deliveryID string,
) (communication.Delivery, error) {
	if requireActor(actor) != nil {
		return communication.Delivery{}, ErrForbidden
	}
	if strings.TrimSpace(deliveryID) == "" {
		return communication.Delivery{}, ErrInvalidInput
	}
	return s.repo.MarkRead(ctx, actor.ID, deliveryID)
}

func (s *Service) MarkAllRead(ctx context.Context, actor identity.User) (int64, error) {
	if requireActor(actor) != nil {
		return 0, ErrForbidden
	}
	return s.repo.MarkAllRead(ctx, actor.ID)
}

func (s *Service) AdminDeliveries(
	ctx context.Context,
	actor identity.User,
	filter communication.DeliveryFilter,
) (communication.DeliveryPage, error) {
	if requireAdmin(actor) != nil {
		return communication.DeliveryPage{}, ErrForbidden
	}
	page, limit, err := normalizePage(filter.Page, filter.Limit, 100)
	if err != nil {
		return communication.DeliveryPage{}, err
	}
	filter.Page, filter.Limit = page, limit
	if filter.Status != "" && !communication.ValidDeliveryStatus(filter.Status) {
		return communication.DeliveryPage{}, ErrInvalidInput
	}
	if filter.Channel != "" && !communication.ValidChannel(filter.Channel) {
		return communication.DeliveryPage{}, ErrInvalidInput
	}
	return s.repo.ListDeliveries(ctx, filter)
}
