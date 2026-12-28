package application

import (
	"context"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func (s *Service) PendingBudgets(ctx context.Context, actorID string) ([]rewards.ReviewBudget, error) {
	if actorID == "" {
		return nil, rewards.ErrReviewForbidden
	}
	return s.repo.PendingBudgets(ctx, actorID)
}

func (s *Service) ApproveBudget(ctx context.Context, actorID, budgetID string, revision int, cap int64) error {
	if actorID == "" {
		return rewards.ErrReviewForbidden
	}
	if !rewardUUID.MatchString(budgetID) || revision < 1 || cap < 0 {
		return rewards.ErrInvalidInput
	}
	return s.repo.ApproveBudget(ctx, actorID, budgetID, revision, cap)
}
