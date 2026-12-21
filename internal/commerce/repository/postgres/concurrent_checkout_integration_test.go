package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

func TestConcurrentDiscountCheckout(t *testing.T) {
	url := os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("dedicated COMMERCE_JOURNEY_TEST_DATABASE_URL not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	suffix := fmt.Sprint(time.Now().UnixNano())
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 4
	name := "checkout-" + suffix
	cfg.ConnConfig.RuntimeParams["application_name"] = name
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	id := func(query string, args ...any) string {
		t.Helper()
		var result string
		if err := db.QueryRow(ctx, query+" RETURNING id::text", args...).Scan(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	user := id(`INSERT INTO users(email,name,password_hash) VALUES($1,'buyer','not-a-login')`, name+"@example.invalid")
	product := id(`INSERT INTO commerce_products(code,product_type,name,price_minor) VALUES($1,'package','checkout fixture',1000)`, "P"+suffix)
	code := "D" + suffix
	discount := id(`INSERT INTO commerce_discount_codes(code,discount_type,fixed_minor,max_redemptions) VALUES($1,'fixed',100,1)`, code)
	if _, err = db.Exec(ctx, `INSERT INTO commerce_discount_scopes(discount_id,scope_type) VALUES($1,'all')`, discount); err != nil {
		t.Fatal(err)
	}

	// Hold the last available discount until both requests have missed the initial lookup.
	gate, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer gate.Rollback(context.Background())
	if _, err = gate.Exec(ctx, `SELECT id FROM commerce_discount_codes WHERE id=$1 FOR UPDATE`, discount); err != nil {
		t.Fatal(err)
	}
	repo := New(db, isolatedAuditStub{})
	create := func(buyer string, in commerce.CheckoutCreate) (commerce.PaymentRequest, error) {
		return repo.CreatePaymentRequest(ctx, buyer, in, commerce.CheckoutPolicy{GatewayMode: commerce.GatewayManualReview, ProviderCode: "manual"}, commerce.RevenuePolicySnapshot{})
	}
	in := commerce.CheckoutCreate{ProductID: product, PaymentMethod: commerce.PaymentTransfer, DiscountCode: code, IdempotencyKey: name}
	type result struct {
		p   commerce.PaymentRequest
		err error
	}
	replies := make(chan result, 2)
	for i := 0; i < 2; i++ {
		go func() { p, err := create(user, in); replies <- result{p, err} }()
	}
	for {
		var waiting int
		if err = db.QueryRow(ctx, `SELECT count(*) FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'`, name).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting == 2 {
			break
		}
		select {
		case early := <-replies:
			t.Fatalf("checkout finished before lock release: %v", early.err)
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		case <-time.After(10 * time.Millisecond):
		}
	}
	if err = gate.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	a, b := <-replies, <-replies
	if a.err != nil || b.err != nil || a.p.ID == "" || a.p.ID != b.p.ID || a.p.FinalAmountMinor != 900 || b.p.FinalAmountMinor != 900 {
		t.Fatalf("same checkout must return one discounted request: %v / %v, same ID=%t", a.err, b.err, a.p.ID == b.p.ID)
	}
	changed := in
	changed.TransferReference = "different"
	if _, err = create(user, changed); !errors.Is(err, commerce.ErrConflict) {
		t.Fatalf("changed request: %v", err)
	}
	another := in
	another.IdempotencyKey += "-new"
	if _, err = create(user, another); !errors.Is(err, commerce.ErrConflict) {
		t.Fatalf("exhausted discount: %v", err)
	}
	other := id(`INSERT INTO users(email,name,password_hash) VALUES($1,'other','not-a-login')`, "other-"+name+"@example.invalid")
	if got, err := create(other, in); !errors.Is(err, commerce.ErrConflict) || got.ID != "" {
		t.Fatalf("another buyer must not receive the replay: %v", err)
	}
	var reserved, requests, redemptions int
	if err = db.QueryRow(ctx, `SELECT reserved_count,
 (SELECT count(*) FROM commerce_payment_requests WHERE user_id=$2),
 (SELECT count(*) FROM commerce_discount_redemptions WHERE discount_id=$1)
 FROM commerce_discount_codes WHERE id=$1`, discount, user).Scan(&reserved, &requests, &redemptions); err != nil || reserved != 1 || requests != 1 || redemptions != 1 {
		t.Fatalf("reserved=%d requests=%d redemptions=%d err=%v", reserved, requests, redemptions, err)
	}

	admin := id(`INSERT INTO users(email,name,password_hash) VALUES($1,'reviewer','not-a-login')`, "admin-"+name+"@example.invalid")
	verifyCheckoutSettlement(t, ctx, db, admin, a.p)
}

type failedCheckoutAudit struct{ err error }

func (f failedCheckoutAudit) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error {
	return f.err
}

func verifyCheckoutSettlement(t *testing.T, ctx context.Context, db *pgxpool.Pool, admin string, p commerce.PaymentRequest) {
	t.Helper()
	review := commerce.PaymentReview{ExpectedRevision: p.Revision, Status: commerce.PaymentPaid, ApprovalEvidence: "isolated checkout"}
	check := func(want commerce.PaymentStatus, remaining, settled int) {
		t.Helper()
		var status commerce.PaymentStatus
		var reserved, redeemed, grants, revenue int
		err := db.QueryRow(ctx, `SELECT p.status,d.reserved_count,d.redeemed_count,
 (SELECT count(*) FROM commerce_entitlements WHERE user_id=p.user_id AND product_id=p.product_id),
 (SELECT count(*) FROM commerce_revenue_entries WHERE payment_request_id=p.id)
 FROM commerce_payment_requests p JOIN commerce_discount_codes d ON d.id=p.discount_id
 WHERE p.id=$1`, p.ID).Scan(&status, &reserved, &redeemed, &grants, &revenue)
		if err != nil || status != want || reserved != remaining || redeemed != settled || grants != settled || revenue != settled {
			t.Fatalf("status=%s reserved=%d redeemed=%d grants=%d revenue=%d err=%v", status, reserved, redeemed, grants, revenue, err)
		}
	}
	failure := errors.New("audit unavailable")
	broken := New(db, failedCheckoutAudit{failure})
	if _, err := broken.ReviewPaymentRequest(ctx, admin, p.ID, review); !errors.Is(err, failure) {
		t.Fatalf("expected audit failure: %v", err)
	}
	check(commerce.PaymentPending, 1, 0)
	repo := New(db, isolatedAuditStub{})
	replies := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() { _, err := repo.ReviewPaymentRequest(ctx, admin, p.ID, review); replies <- err }()
	}
	first, second := <-replies, <-replies
	if first != nil {
		first, second = second, first
	}
	if first != nil || !errors.Is(second, commerce.ErrVersionConflict) {
		t.Fatalf("expected one paid and one stale review: %v / %v", first, second)
	}
	check(commerce.PaymentPaid, 0, 1)
}
