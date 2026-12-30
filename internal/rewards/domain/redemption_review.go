package domain

import (
	"errors"
	"time"
)

// RedemptionReview is a bounded, private administrator read model. It omits
// the fulfillment target, failure details, idempotency keys and user identity.
const RedemptionReviewLimit = 20

var ErrRedemptionReviewForbidden = errors.New("redemption review forbidden")

type RedemptionReviewItem struct {
	ID        string           `json:"id"`
	Status    RedemptionStatus `json:"status"`
	APAmount  int64            `json:"apAmount,string"`
	CreatedAt time.Time        `json:"createdAt"`
	UpdatedAt time.Time        `json:"updatedAt"`
}
type RedemptionReviewCursor struct {
	CreatedAt time.Time `json:"createdAt"`
	ID        string    `json:"id"`
}

type RedemptionReview struct {
	AccountID  string                  `json:"accountId"`
	Status     RedemptionStatus        `json:"status"`
	Limit      int                     `json:"limit"`
	Before     *RedemptionReviewCursor `json:"before,omitempty"`
	NextCursor *RedemptionReviewCursor `json:"nextCursor,omitempty"`
	HasMore    bool                    `json:"hasMore"`
	Items      []RedemptionReviewItem  `json:"items"`
}
