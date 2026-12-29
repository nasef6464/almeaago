package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

// AdminActivity reads all campaign budgets in one query and bounds the ledger independently.
func (r *Repository) AdminActivity(ctx context.Context) (rewards.AdminActivity, error) {
	var out rewards.AdminActivity
	rows, err := r.db.Query(ctx, `
SELECT b.id::text, b.campaign_id::text, b.funding_source, COALESCE(b.school_id::text,''),
       b.ap_cap, b.ap_reserved, b.ap_spent, b.revision, b.created_at, b.updated_at, a.approved_at
FROM reward_budgets b
LEFT JOIN reward_budget_approvals a ON a.budget_id=b.id AND a.revision=b.revision AND a.ap_cap=b.ap_cap
ORDER BY b.campaign_id, b.id`)
	if err != nil {
		return out, err
	}
	out.Budgets, err = pgx.CollectRows(rows, pgx.RowToStructByPos[rewards.Budget])
	if err != nil {
		return out, err
	}
	rows, err = r.db.Query(ctx, `
SELECT id::text, code, version, COALESCE(campaign_id::text,''), event_type, xp_amount, ap_amount,
       per_user_limit, status, conditions, created_at
FROM reward_rules ORDER BY code, version DESC`)
	if err != nil {
		return out, err
	}
	out.Rules, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (rewards.Rule, error) {
		var rule rewards.Rule
		err := row.Scan(&rule.ID, &rule.Code, &rule.Version, &rule.CampaignID, &rule.EventType, &rule.XPAmount, &rule.APAmount,
			&rule.PerUserLimit, &rule.Status, &rule.Conditions, &rule.CreatedAt)
		return rule, err
	})
	if err != nil {
		return out, err
	}
	rows, err = r.db.Query(ctx, `
SELECT id::text, account_id::text, currency, entry_type, signed_delta, created_at
FROM reward_ledger_entries ORDER BY created_at DESC, id DESC LIMIT 30`)
	if err != nil {
		return out, err
	}
	out.Entries, err = pgx.CollectRows(rows, pgx.RowToStructByPos[rewards.AdminEntry])
	return out, err
}
