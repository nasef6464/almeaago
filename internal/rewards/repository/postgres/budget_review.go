package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

// Both views compare gross AP grants, not spend redemptions or XP. Filtering
// inside the join preserves budgets without grants and keeps a single snapshot.
const budgetReviewSQL = `
SELECT b.id::text, b.ap_cap, b.ap_reserved, b.ap_spent, COALESCE(SUM(e.amount), 0)
FROM reward_budgets b
LEFT JOIN reward_ledger_entries e
  ON e.budget_id=b.id AND e.currency='ap' AND e.entry_type='grant'
`

func scanBudgetReview(row pgx.Row) (rewards.BudgetReconciliationReport, error) {
	var rep rewards.BudgetReconciliationReport
	err := row.Scan(&rep.BudgetID, &rep.BudgetAPCap, &rep.BudgetAPReserved, &rep.BudgetAPSpent, &rep.LedgerGrantedAP)
	if err != nil {
		return rep, mapError(err)
	}
	rep.WithinCap = rep.BudgetAPReserved <= rep.BudgetAPCap-rep.BudgetAPSpent
	rep.Consistent = rep.WithinCap && rep.BudgetAPSpent == rep.LedgerGrantedAP
	return rep, nil
}

func (r *Repository) ReconcileBudget(ctx context.Context, budgetID string) (rewards.BudgetReconciliationReport, error) {
	return scanBudgetReview(r.db.QueryRow(ctx, budgetReviewSQL+" WHERE b.id=$1::uuid GROUP BY b.id", budgetID))
}

func (r *Repository) ReconcileBudgets(ctx context.Context) ([]rewards.BudgetReconciliationReport, error) {
	rows, err := r.db.Query(ctx, budgetReviewSQL+" GROUP BY b.id ORDER BY b.id")
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (rewards.BudgetReconciliationReport, error) { return scanBudgetReview(row) })
}
