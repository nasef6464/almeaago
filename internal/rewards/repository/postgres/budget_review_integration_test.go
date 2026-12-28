package postgres

import (
	"context"
	"testing"
)

func TestBudgetReviewSnapshot(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	repo := New(db, nil)
	var campaign, first, second string
	err := db.QueryRow(ctx, `
 WITH c AS (
   INSERT INTO reward_campaigns(code,title) VALUES ('review-'||uuidv7()::text,'Draft review') RETURNING id
 ), reserved AS (
   INSERT INTO reward_budgets(campaign_id,funding_source,ap_cap,ap_reserved)
   SELECT id,'platform',20,20 FROM c RETURNING id
 ), mismatch AS (
   INSERT INTO reward_budgets(campaign_id,funding_source,ap_cap,ap_reserved,ap_spent)
   SELECT id,'promo',20,19,1 FROM c RETURNING id
 )
 SELECT c.id::text,reserved.id::text,mismatch.id::text FROM c,reserved,mismatch`).Scan(&campaign, &first, &second)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(ctx, "DELETE FROM reward_campaigns WHERE id=$1::uuid AND status='draft'", campaign); err != nil {
			t.Error(err)
		}
	})
	reports, err := repo.ReconcileBudgets(ctx)
	if err != nil {
		t.Fatal(err)
	}
	found := 0
	for _, report := range reports {
		if report.BudgetID != first && report.BudgetID != second {
			continue
		}
		found++
		single, err := repo.ReconcileBudget(ctx, report.BudgetID)
		if err != nil || single != report {
			t.Fatalf("single and bulk reports differ: %v", err)
		}
		if report.Consistent != (report.BudgetID == first) || !report.WithinCap || report.BudgetAPReserved+report.BudgetAPSpent != 20 || report.LedgerGrantedAP != 0 {
			t.Fatalf("unexpected review: %+v", report)
		}
	}
	if found != 2 {
		t.Fatalf("expected both budgets, got %d", found)
	}
}
