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
SELECT id::text, campaign_id::text, funding_source, COALESCE(school_id::text,''), ap_cap, ap_reserved, ap_spent, revision, created_at, updated_at
FROM reward_budgets ORDER BY campaign_id, id`)
	if err != nil {
		return out, err
	}
	out.Budgets, err = pgx.CollectRows(rows, pgx.RowToStructByPos[rewards.Budget])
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
