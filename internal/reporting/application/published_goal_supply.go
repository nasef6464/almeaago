package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

const publishedGoalSupplyPageSize = 25

func (s *Service) PublishedGoalSupply(ctx context.Context, actor identity.User, page int) (reporting.PublishedGoalSupplyPage, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleAdmin) {
		return reporting.PublishedGoalSupplyPage{}, ErrForbidden
	}
	if page < 1 || page > MaxPageNumber {
		return reporting.PublishedGoalSupplyPage{}, ErrInvalidInput
	}
	offset := int64(page-1) * publishedGoalSupplyPageSize
	items, err := s.repo.PublishedGoalSupply(ctx, actor.ID, s.now().UTC(), offset, publishedGoalSupplyPageSize+1)
	if err != nil {
		return reporting.PublishedGoalSupplyPage{}, err
	}
	hasMore := len(items) > publishedGoalSupplyPageSize
	if hasMore {
		items = items[:publishedGoalSupplyPageSize]
	}
	return reporting.PublishedGoalSupplyPage{Items: items, HasMore: hasMore && page < MaxPageNumber}, nil
}
