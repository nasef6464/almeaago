package postgres

import (
	"context"
	"errors"
	"testing"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func TestIndependentBudgetApproval(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	var creator, reviewer, budget string
	err := db.QueryRow(ctx, `
 WITH maker AS (
   INSERT INTO users(email,name,password_hash) VALUES (uuidv7()::text||'@example.invalid','Creator','no-login') RETURNING id
 ), reviewer AS (
   INSERT INTO users(email,name,password_hash) VALUES (uuidv7()::text||'@example.invalid','Reviewer','no-login') RETURNING id
 ), draft AS (
   INSERT INTO reward_campaigns(code,title,created_by)
   SELECT uuidv7()::text,'Approval fixture',id FROM maker RETURNING id
 ), budget AS (
   INSERT INTO reward_budgets(campaign_id,funding_source,ap_cap)
   SELECT id,'platform',731 FROM draft RETURNING id
 )
 SELECT maker.id::text,reviewer.id::text,budget.id::text FROM maker,reviewer,budget`).Scan(&creator, &reviewer, &budget)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, auditStub{})
	if _, err = repo.PendingBudgets(ctx, reviewer); !errors.Is(err, rewards.ErrReviewForbidden) {
		t.Fatalf("implicit reviewer: %v", err)
	}
	_, err = db.Exec(ctx, `INSERT INTO reward_budget_reviewers(user_id,assigned_by) VALUES ($1,$2),($2,$1)`, creator, reviewer)
	if err != nil {
		t.Fatal(err)
	}
	if err = repo.ApproveBudget(ctx, creator, budget, 1, 731); !errors.Is(err, rewards.ErrReviewForbidden) {
		t.Fatalf("self approval: %v", err)
	}
	if err = repo.ApproveBudget(ctx, reviewer, budget, 1, 730); !errors.Is(err, rewards.ErrConflict) {
		t.Fatalf("wrong amount: %v", err)
	}
	// Unattributed drafts and non-platform funding must never enter this queue.
	if _, err = db.Exec(ctx, "UPDATE reward_budgets SET funding_source='promo' WHERE id=$1", budget); err != nil {
		t.Fatal(err)
	}
	if err = repo.ApproveBudget(ctx, reviewer, budget, 1, 731); !errors.Is(err, rewards.ErrConflict) {
		t.Fatalf("non-platform funding: %v", err)
	}
	if _, err = db.Exec(ctx, "UPDATE reward_budgets SET funding_source='platform' WHERE id=$1", budget); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE reward_campaigns SET created_by=NULL WHERE id=(SELECT campaign_id FROM reward_budgets WHERE id=$1)`, budget); err != nil {
		t.Fatal(err)
	}
	if err = repo.ApproveBudget(ctx, reviewer, budget, 1, 731); !errors.Is(err, rewards.ErrConflict) {
		t.Fatalf("unknown creator: %v", err)
	}
	if _, err = db.Exec(ctx, `UPDATE reward_campaigns SET created_by=$2 WHERE id=(SELECT campaign_id FROM reward_budgets WHERE id=$1)`, budget, creator); err != nil {
		t.Fatal(err)
	}
	failed := errors.New("approval audit failed")
	if err = New(db, rejectedRewardAudit{failed}).ApproveBudget(ctx, reviewer, budget, 1, 731); !errors.Is(err, failed) {
		t.Fatalf("rollback: %v", err)
	}
	results := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() { results <- repo.ApproveBudget(ctx, reviewer, budget, 1, 731) }()
	}
	a, b := <-results, <-results
	if !((a == nil && errors.Is(b, rewards.ErrConflict)) || (b == nil && errors.Is(a, rewards.ErrConflict))) {
		t.Fatalf("concurrent approvals: %v %v", a, b)
	}
	if _, err = db.Exec(ctx, "UPDATE reward_budgets SET revision=revision+1 WHERE id=$1", budget); err != nil {
		t.Fatal(err)
	}
	if err = repo.ApproveBudget(ctx, reviewer, budget, 1, 731); !errors.Is(err, rewards.ErrConflict) {
		t.Fatalf("stale version: %v", err)
	}
	if _, err = db.Exec(ctx, "UPDATE reward_budget_reviewers SET revoked_at=now() WHERE user_id=$1", reviewer); err != nil {
		t.Fatal(err)
	}
	if err = repo.ApproveBudget(ctx, reviewer, budget, 2, 731); !errors.Is(err, rewards.ErrReviewForbidden) {
		t.Fatalf("revoked: %v", err)
	}
}
