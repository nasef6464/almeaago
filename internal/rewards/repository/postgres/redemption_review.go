package postgres

import (
	"context"
	"time"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

// A single bounded read distinguishes an existing account with no rows from
// a nonexistent account. No balances, grants, campaigns or redemptions change.
func (r *Repository) ReviewRedemptions(ctx context.Context, accountID string, status rewards.RedemptionStatus, before *rewards.RedemptionReviewCursor) (rewards.RedemptionReview, error) {
	out := rewards.RedemptionReview{AccountID: accountID, Status: status, Limit: rewards.RedemptionReviewLimit, Items: []rewards.RedemptionReviewItem{}, Before: before}
	args := []any{accountID, status, rewards.RedemptionReviewLimit + 1}
	predicate := ""
	if before != nil {
		predicate = " AND (created_at,id) < ($4::timestamptz,$5::uuid)"
		args = append(args, before.CreatedAt.UTC(), before.ID)
	}
	rows, err := r.db.Query(ctx, `
 SELECT a.id::text, d.id::text, d.status, d.ap_amount, d.created_at, d.updated_at
 FROM reward_accounts a
 LEFT JOIN LATERAL (
  SELECT id,status,ap_amount,created_at,updated_at
  FROM reward_redemptions
  WHERE account_id=a.id AND status=$2`+predicate+`
  ORDER BY created_at DESC,id DESC LIMIT $3
 ) d ON true
 WHERE a.id=$1::uuid
 ORDER BY d.created_at DESC NULLS LAST,d.id DESC NULLS LAST
 `, args...)
	if err != nil {
		return rewards.RedemptionReview{}, mapError(err)
	}
	defer rows.Close()
	found := false
	for rows.Next() {
		var itemID, state *string
		var ap *int64
		var created, updated *time.Time
		if err = rows.Scan(&out.AccountID, &itemID, &state, &ap, &created, &updated); err != nil {
			return rewards.RedemptionReview{}, err
		}
		found = true
		if itemID == nil {
			continue
		}
		if state == nil || ap == nil || created == nil || updated == nil {
			return rewards.RedemptionReview{}, rewards.ErrConflict
		}
		out.Items = append(out.Items, rewards.RedemptionReviewItem{ID: *itemID, Status: rewards.RedemptionStatus(*state), APAmount: *ap, CreatedAt: created.UTC(), UpdatedAt: updated.UTC()})
	}
	if err = rows.Err(); err != nil {
		return rewards.RedemptionReview{}, mapError(err)
	}
	if !found {
		return rewards.RedemptionReview{}, rewards.ErrNotFound
	}
	if len(out.Items) > out.Limit {
		out.HasMore = true
		out.Items = out.Items[:out.Limit]
		last := out.Items[len(out.Items)-1]
		out.NextCursor = &rewards.RedemptionReviewCursor{CreatedAt: last.CreatedAt, ID: last.ID}
	}
	return out, nil
}
