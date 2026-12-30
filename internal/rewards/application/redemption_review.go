package application

import (
	"context"
	"errors"
	"regexp"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

// This read-only port deliberately cannot reserve, release, or fulfill anything.
type RedemptionReviewStore interface {
	ReviewRedemptions(context.Context, string, rewards.RedemptionStatus, *rewards.RedemptionReviewCursor) (rewards.RedemptionReview, error)
}

var redemptionAccountID = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func (s *Service) ReviewRedemptions(ctx context.Context, actor identity.User, accountID string, status rewards.RedemptionStatus, before *rewards.RedemptionReviewCursor) (rewards.RedemptionReview, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return rewards.RedemptionReview{}, rewards.ErrRedemptionReviewForbidden
	}
	if !redemptionAccountID.MatchString(accountID) {
		return rewards.RedemptionReview{}, rewards.ErrInvalidInput
	}
	switch status {
	case rewards.RedemptionReserved, rewards.RedemptionFulfilled, rewards.RedemptionReleased, rewards.RedemptionFailed:
	default:
		return rewards.RedemptionReview{}, rewards.ErrInvalidInput
	}
	if before != nil {
		if !redemptionAccountID.MatchString(before.ID) || before.CreatedAt.IsZero() {
			return rewards.RedemptionReview{}, rewards.ErrInvalidInput
		}
		before = &rewards.RedemptionReviewCursor{ID: strings.ToLower(before.ID), CreatedAt: before.CreatedAt.UTC()}
	}
	reader, ok := s.repo.(RedemptionReviewStore)
	if !ok {
		return rewards.RedemptionReview{}, errors.New("redemption review is unavailable")
	}
	return reader.ReviewRedemptions(ctx, strings.ToLower(accountID), status, before)
}
