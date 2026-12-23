package application

import (
	"context"
	"regexp"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

var draftFigureUUID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// DraftFigureURL is the only route that signs private draft-figure reads.
// The approval transaction, not upload completion, grants public access.
func (s *Service) DraftFigureURL(ctx context.Context, actor identity.User, id string) (string, error) {
	if !draftFigureUUID.MatchString(id) {
		return "", media.ErrNotFound
	}
	asset, err := s.repo.Get(ctx, id)
	if err != nil {
		return "", err
	}
	if asset.Status != media.StatusActive || !media.IsDraftFigureKey(asset.ObjectKey) ||
		!(media.IsReleasedDraftFigure(asset) || (actor.ID != "" && actor.HasRole(identity.RoleAdmin))) {
		return "", media.ErrNotFound
	}
	provider, ok := s.provider.(getPresigner)
	if !ok {
		return "", media.ErrUnavailable
	}
	return provider.PresignGet(asset.ObjectKey, time.Minute)
}
