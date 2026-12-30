package postgres

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func TestReadOnlyRedemptionReviewPostgres(t *testing.T) {
	dsn := os.Getenv("REWARDS_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated reward test database required")
	}
	u, err := url.Parse(dsn)
	if err != nil || u.Hostname() != "127.0.0.1" {
		t.Fatal("loopback fixture required")
	}
	ctx := context.Background()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	for _, table := range []string{"reward_accounts", "reward_redemptions", "reward_ledger_entries"} {
		exec("CREATE TEMP TABLE " + table + " (LIKE public." + table + " INCLUDING ALL)")
	}
	const account = "00000000-0000-4000-8000-000000000001"
	const other = "00000000-0000-4000-8000-000000000002"
	const empty = "00000000-0000-4000-8000-000000000003"
	const missing = "00000000-0000-4000-8000-000000000004"
	for i, id := range []string{account, other, empty} {
		exec(`INSERT INTO reward_accounts(id,subject_type,user_id,ap_available,ap_reserved,ap_spent) VALUES($1,'user',$2,90,10,5)`, id, fmt.Sprintf("00000000-0000-4000-8000-0000000001%02d", i))
	}
	base := time.Date(2026, 12, 28, 8, 0, 0, 0, time.UTC)
	for i := 1; i <= 21; i++ {
		exec(`INSERT INTO reward_redemptions(id,account_id,ap_amount,status,idempotency_key,target_kind,target_id,failure_reason,created_at,updated_at) VALUES($1,$2,$3,'reserved',$4,'fixture','private-target','private-reason',$5,$5)`, fmt.Sprintf("00000000-0000-4000-8000-0000000002%02d", i), account, i, fmt.Sprintf("fixture-reserved-%d", i), base.Add(time.Duration(i)*time.Minute))
	}
	tie := base.Add(2*time.Minute + 123456*time.Microsecond)
	for i, id := range []string{"00000000-0000-4000-8000-000000000298", "00000000-0000-4000-8000-000000000299"} {
		exec(`INSERT INTO reward_redemptions(id,account_id,ap_amount,status,idempotency_key,target_kind,target_id,created_at,updated_at) VALUES($1,$2,$3,'reserved',$4,'fixture','private-target',$5,$5)`, id, account, 22+i, fmt.Sprintf("fixture-tie-%d", i), tie)
	}
	for i, status := range []rewards.RedemptionStatus{rewards.RedemptionFulfilled, rewards.RedemptionReleased, rewards.RedemptionFailed} {
		exec(`INSERT INTO reward_redemptions(account_id,ap_amount,status,idempotency_key,target_kind,target_id,created_at,updated_at) VALUES($1,3,$2,$3,'fixture','private-target',$4,$4)`, account, status, fmt.Sprintf("fixture-status-%d", i), base)
	}
	exec(`INSERT INTO reward_redemptions(account_id,ap_amount,status,idempotency_key,target_kind,target_id) VALUES($1,99,'reserved','other-fixture','fixture','private-other')`, other)
	exec(`INSERT INTO reward_ledger_entries(account_id,currency,entry_type,amount,signed_delta,source_event_type,source_event_id,idempotency_key) VALUES($1,'ap','adjustment',15,15,'fixture','rw4-ledger','rw4-ledger-fixture')`, account)
	snapshot := func() string {
		t.Helper()
		var s string
		if err := db.QueryRow(ctx, `SELECT jsonb_build_array(
  (SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM reward_accounts a),
  (SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM reward_redemptions r),
  (SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM reward_ledger_entries l))::text`).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	before := snapshot()
	repo := New(db, nil)
	page, err := repo.ReviewRedemptions(ctx, account, rewards.RedemptionReserved, nil)
	if err != nil || page.AccountID != account || page.Status != rewards.RedemptionReserved || page.Limit != 20 || !page.HasMore || len(page.Items) != 20 || page.Items[0].APAmount != 21 || page.Items[19].APAmount != 23 || page.Before != nil || page.NextCursor == nil || page.NextCursor.ID != page.Items[19].ID || !page.NextCursor.CreatedAt.Equal(tie) {
		t.Fatalf("incorrect bounded status/order: %+v %v", page, err)
	}
	for _, item := range page.Items {
		if item.Status != rewards.RedemptionReserved || item.APAmount == 99 {
			t.Fatal("cross-account/status data")
		}
	}
	cursor := *page.NextCursor
	second, err := repo.ReviewRedemptions(ctx, account, rewards.RedemptionReserved, &cursor)
	if err != nil || second.HasMore || second.NextCursor != nil || second.Before == nil || second.Before.ID != cursor.ID || len(second.Items) != 3 || second.Items[0].APAmount != 22 || second.Items[1].APAmount != 2 || second.Items[2].APAmount != 1 {
		t.Fatalf("cursor tie/precision mismatch: %+v %v", second, err)
	}
	// The cursor does not broaden scope even when supplied with another account or status.
	otherPage, err := repo.ReviewRedemptions(ctx, other, rewards.RedemptionReserved, &cursor)
	if err != nil || len(otherPage.Items) != 0 || otherPage.AccountID != other || otherPage.HasMore {
		t.Fatalf("other cursor scope: %+v %v", otherPage, err)
	}
	endCursor := rewards.RedemptionReviewCursor{CreatedAt: second.Items[2].CreatedAt, ID: second.Items[2].ID}
	last, err := repo.ReviewRedemptions(ctx, account, rewards.RedemptionReserved, &endCursor)
	if err != nil || last.Items == nil || len(last.Items) != 0 || last.HasMore || last.NextCursor != nil {
		t.Fatalf("empty existing final page: %+v %v", last, err)
	}
	for _, status := range []rewards.RedemptionStatus{rewards.RedemptionFulfilled, rewards.RedemptionReleased, rewards.RedemptionFailed} {
		page, err = repo.ReviewRedemptions(ctx, account, status, nil)
		if err != nil || page.HasMore || len(page.Items) != 1 || page.Items[0].Status != status {
			t.Fatalf("wrong status %s: %+v %v", status, page, err)
		}
	}
	page, err = repo.ReviewRedemptions(ctx, empty, rewards.RedemptionReserved, nil)
	if err != nil || page.Items == nil || len(page.Items) != 0 || page.HasMore {
		t.Fatalf("actual empty %v %+v", err, page)
	}
	if _, err = repo.ReviewRedemptions(ctx, missing, rewards.RedemptionReserved, nil); !errors.Is(err, rewards.ErrNotFound) {
		t.Fatalf("missing account: %v", err)
	}
	if before != snapshot() {
		t.Fatal("read-only review changed account, redemption, or ledger data")
	}
	// A new record newer than the cursor must not shift the older page.
	exec(`INSERT INTO reward_redemptions(account_id,ap_amount,status,idempotency_key,target_kind,target_id,created_at,updated_at) VALUES($1,24,'reserved','fixture-newer','fixture','private-target',$2,$2)`, account, base.Add(22*time.Minute))
	inserted := snapshot()
	repeated, err := repo.ReviewRedemptions(ctx, account, rewards.RedemptionReserved, &cursor)
	if err != nil || len(repeated.Items) != 3 || repeated.Items[0].ID != second.Items[0].ID || repeated.Items[1].ID != second.Items[1].ID || repeated.Items[2].ID != second.Items[2].ID || repeated.HasMore || inserted != snapshot() {
		t.Fatalf("older page shifted or mutated: %+v %v", repeated, err)
	}
	t.Log("ACTUAL_RW4_REDEMPTION_REVIEW_CURSOR")
	t.Log("ACTUAL_RW4_REDEMPTION_REVIEW_READ_ONLY")
}
