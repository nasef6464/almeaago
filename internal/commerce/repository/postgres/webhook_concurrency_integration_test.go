package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

func percentile(samples []time.Duration, pct int) time.Duration {
	if len(samples) == 0 {
		return 0
	}
	sorted := slices.Clone(samples)
	slices.Sort(sorted)
	idx := (len(sorted)*pct+99)/100 - 1
	if idx < 0 {
		idx = 0
	}
	if idx >= len(sorted) {
		idx = len(sorted) - 1
	}
	return sorted[idx]
}

func TestConcurrentWebhookAndAdminSettlementIdempotencyPostgres(t *testing.T) {
	url := os.Getenv("RELIABILITY_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("RELIABILITY_TEST_DATABASE_URL not set")
	}
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("loopback database required")
	}
	cfg.MaxConns = 12
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	suffix := fmt.Sprint(time.Now().UnixNano())
	id := func(query string, args ...any) string {
		t.Helper()
		var out string
		if err := db.QueryRow(ctx, query+" RETURNING id::text", args...).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}

	user := id(`INSERT INTO users(email,name,password_hash) VALUES($1,'buyer','unusable')`, "wh-"+suffix+"@example.invalid")
	admin := id(`INSERT INTO users(email,name,password_hash) VALUES($1,'admin','unusable')`, "wh-admin-"+suffix+"@example.invalid")
	product := id(`INSERT INTO commerce_products(code,product_type,name,price_minor) VALUES($1,'package','webhook fixture',1000)`, "WHP-"+suffix)
	discount := id(`INSERT INTO commerce_discount_codes(code,discount_type,fixed_minor,max_redemptions) VALUES($1,'fixed',100,1)`, "WHD-"+suffix)
	if _, err := db.Exec(ctx, `INSERT INTO commerce_discount_scopes(discount_id,scope_type) VALUES($1,'all')`, discount); err != nil {
		t.Fatal(err)
	}

	repo := New(db, isolatedAuditStub{})

	// 1. Concurrent identical webhook deliveries must settle once with zero duplicate entitlements or revenue.
	created, err := repo.CreatePaymentRequest(ctx, user, commerce.CheckoutCreate{
		ProductID: product, PaymentMethod: commerce.PaymentCard, DiscountCode: "WHD-" + suffix, IdempotencyKey: "wh-k1-" + suffix,
	}, commerce.CheckoutPolicy{GatewayMode: commerce.GatewayWebhook, ProviderCode: "tap"}, commerce.RevenuePolicySnapshot{})
	if err != nil {
		t.Fatalf("CreatePaymentRequest: %v", err)
	}

	amount := created.FinalAmountMinor
	occurred := time.Now().UTC()
	event := commerce.ProviderEvent{
		EventID:          "evt-" + suffix,
		PaymentRequestID: created.ID,
		TransactionID:    "txn-" + suffix,
		Status:           commerce.ProviderPaid,
		AmountMinor:      &amount,
		Currency:         created.Currency,
		OccurredAt:       &occurred,
		PayloadSHA256:    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
	}

	const webhookWorkers = 8
	type whOut struct {
		res commerce.ProviderEventResult
		dur time.Duration
		err error
	}
	results := make(chan whOut, webhookWorkers)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := 0; i < webhookWorkers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			t0 := time.Now()
			res, applyErr := repo.ApplyProviderEvent(ctx, "tap", event)
			results <- whOut{res: res, dur: time.Since(t0), err: applyErr}
		}()
	}
	close(start)
	wg.Wait()
	close(results)

	winners, duplicates := 0, 0
	latencies := make([]time.Duration, 0, webhookWorkers)
	for out := range results {
		latencies = append(latencies, out.dur)
		if out.err != nil {
			t.Fatalf("concurrent ApplyProviderEvent error: %v", out.err)
		}
		if out.res.Duplicate {
			duplicates++
		} else {
			winners++
		}
	}
	if winners != 1 || duplicates != webhookWorkers-1 {
		t.Fatalf("want 1 winner and %d duplicates, got %d/%d", webhookWorkers-1, winners, duplicates)
	}
	t.Logf("concurrent webhook (%d workers): p50=%s p95=%s p99=%s", webhookWorkers, percentile(latencies, 50), percentile(latencies, 95), percentile(latencies, 99))

	var entCount, revCount, redeemedCount, reservedCount int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_entitlements WHERE source_id=$1`, created.ID).Scan(&entCount); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_revenue_entries WHERE payment_request_id=$1::uuid`, created.ID).Scan(&revCount); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `SELECT redeemed_count, reserved_count FROM commerce_discount_codes WHERE id=$1::uuid`, discount).Scan(&redeemedCount, &reservedCount); err != nil {
		t.Fatal(err)
	}
	if entCount != 1 || revCount != 1 || redeemedCount != 1 || reservedCount != 0 {
		t.Fatalf("invariant violation: entitlements=%d revenue=%d redeemed=%d reserved=%d", entCount, revCount, redeemedCount, reservedCount)
	}

	// 2. Concurrent admin review vs webhook settlement on the same pending request must produce exactly one grant and one revenue row.
	created2, err := repo.CreatePaymentRequest(ctx, user, commerce.CheckoutCreate{
		ProductID: product, PaymentMethod: commerce.PaymentCard, IdempotencyKey: "wh-k2-" + suffix,
	}, commerce.CheckoutPolicy{GatewayMode: commerce.GatewayWebhook, ProviderCode: "tap"}, commerce.RevenuePolicySnapshot{})
	if err != nil {
		t.Fatalf("CreatePaymentRequest 2: %v", err)
	}
	amt2 := created2.FinalAmountMinor
	event2 := commerce.ProviderEvent{
		EventID:          "evt2-" + suffix,
		PaymentRequestID: created2.ID,
		TransactionID:    "txn2-" + suffix,
		Status:           commerce.ProviderPaid,
		AmountMinor:      &amt2,
		Currency:         created2.Currency,
		OccurredAt:       &occurred,
		PayloadSHA256:    "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
	}

	errCh := make(chan error, 2)
	start2 := make(chan struct{})
	wg.Add(2)
	go func() {
		defer wg.Done()
		<-start2
		_, e := repo.ApplyProviderEvent(ctx, "tap", event2)
		errCh <- e
	}()
	go func() {
		defer wg.Done()
		<-start2
		_, e := repo.ReviewPaymentRequest(ctx, admin, created2.ID, commerce.PaymentReview{
			ExpectedRevision: created2.Revision,
			Status:           commerce.PaymentPaid,
			ReviewerNotes:    "race test",
		})
		if errors.Is(e, commerce.ErrVersionConflict) {
			e = nil
		}
		errCh <- e
	}()
	close(start2)
	wg.Wait()
	close(errCh)
	for e := range errCh {
		if e != nil {
			t.Fatalf("admin vs webhook race unexpected error: %v", e)
		}
	}

	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_entitlements WHERE source_id=$1`, created2.ID).Scan(&entCount); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_revenue_entries WHERE payment_request_id=$1::uuid`, created2.ID).Scan(&revCount); err != nil {
		t.Fatal(err)
	}
	if entCount != 1 || revCount != 1 {
		t.Fatalf("admin vs webhook invariant violation: entitlements=%d revenue=%d", entCount, revCount)
	}
}
