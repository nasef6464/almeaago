package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

const reviewerExists = `SELECT EXISTS(SELECT 1 FROM reward_budget_reviewers WHERE user_id=$1::uuid AND revoked_at IS NULL)`

// The campaign and its budget are created atomically by the same actor.
// Never infer a creator for legacy drafts with no recorded author.
const reviewableBudget = `
FROM reward_budgets b JOIN reward_campaigns c ON c.id=b.campaign_id
WHERE c.status='draft' AND c.scope_type='platform' AND c.school_id IS NULL
  AND b.funding_source='platform' AND b.school_id IS NULL
  AND b.ap_reserved=0 AND b.ap_spent=0 AND c.created_by IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM reward_budget_approvals a WHERE a.budget_id=b.id AND a.revision=b.revision)
`

func (r *Repository) PendingBudgets(ctx context.Context, actorID string) ([]rewards.ReviewBudget, error) {
	var allowed bool
	if err := r.db.QueryRow(ctx, reviewerExists, actorID).Scan(&allowed); err != nil {
		return nil, err
	}
	if !allowed {
		return nil, rewards.ErrReviewForbidden
	}
	rows, err := r.db.Query(ctx, `SELECT b.id::text,c.code,c.title,b.revision,b.ap_cap `+reviewableBudget+`
 AND c.created_by<>$1::uuid AND EXISTS (SELECT 1 FROM reward_budget_reviewers WHERE user_id=$1::uuid AND revoked_at IS NULL)
 ORDER BY b.created_at,b.id`, actorID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[rewards.ReviewBudget])
}

func (r *Repository) ApproveBudget(ctx context.Context, actorID, budgetID string, revision int, cap int64) error {
	if r.audit == nil {
		return errors.New("budget approval audit unavailable")
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Serialize revocation with the decision, independently of any UI capability hint.
	var allowed bool
	err = tx.QueryRow(ctx, `SELECT true FROM reward_budget_reviewers WHERE user_id=$1::uuid AND revoked_at IS NULL FOR SHARE`, actorID).Scan(&allowed)
	if errors.Is(err, pgx.ErrNoRows) {
		return rewards.ErrReviewForbidden
	}
	if err != nil {
		return err
	}
	var creator string
	var currentRevision int
	var currentCap int64
	err = tx.QueryRow(ctx, `SELECT c.created_by::text,b.revision,b.ap_cap `+reviewableBudget+`
 AND b.id=$1::uuid FOR UPDATE OF b,c`, budgetID).Scan(&creator, &currentRevision, &currentCap)
	if errors.Is(err, pgx.ErrNoRows) {
		return rewards.ErrConflict
	}
	if err != nil {
		return err
	}
	if creator == actorID {
		return rewards.ErrReviewForbidden
	}
	if currentRevision != revision || currentCap != cap {
		return rewards.ErrConflict
	}
	_, err = tx.Exec(ctx, `
 INSERT INTO reward_budget_approvals(budget_id,revision,ap_cap,creator_id,reviewer_id)
 VALUES ($1::uuid,$2,$3,$4::uuid,$5::uuid)`, budgetID, revision, cap, creator, actorID)
	if err != nil {
		return mapError(err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID: actorID, Action: "rewards.budget.approve", ResourceType: "reward_budget", ResourceID: budgetID,
		Status: "success", Metadata: map[string]any{"revision": revision, "apCap": cap},
	}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
