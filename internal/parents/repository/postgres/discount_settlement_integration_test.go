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
	commercerepo "github.com/nasef6464/almeaago/internal/commerce/repository/postgres"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	orgrepo "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	parents "github.com/nasef6464/almeaago/internal/parents/domain"
)

type checkoutAuditStub struct{}

func (checkoutAuditStub) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error { return nil }

type failAfterRelease struct {
	DiscountReleaser
	failure error
}

func (f failAfterRelease) ReleaseDiscountTx(ctx context.Context, tx pgx.Tx, id string) error {
	if err := f.DiscountReleaser.ReleaseDiscountTx(ctx, tx, id); err != nil {
		return err
	}
	return f.failure
}

// Requires a disposable, fully migrated database, like TestIsolatedPackageCheckoutJourney.
func TestPaymentRequestID(t *testing.T) {
	const canonical = "018f0000-0000-7000-b000-000000000001"
	id, ok := paymentRequestID(" " + canonical + " ")
	if !ok || id.String() != canonical {
		t.Fatal("expected a canonical request ID")
	}
	for _, invalid := range []string{"", "bad", "018F0000-0000-7000-B000-000000000001", "018f000000007000b000000000000001"} {
		if _, valid := paymentRequestID(invalid); valid {
			t.Errorf("unexpected payment match for %q", invalid)
		}
	}
}

func TestParentDiscountSettlementPostgres(t *testing.T) {
	dsn := os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("dedicated COMMERCE_JOURNEY_TEST_DATABASE_URL not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	suffix := fmt.Sprint(time.Now().UnixNano())
	insertID := func(sql string, args ...any) string {
		t.Helper()
		var id string
		if err := db.QueryRow(ctx, sql+" RETURNING id::text", args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	user := func(name string) string {
		return insertID(`INSERT INTO users(email,name,password_hash,status) VALUES($1,$2,'not-a-login','active')`, name+suffix+"@example.invalid", name)
	}
	parent, student, other := user("parent"), user("student"), user("other")
	exec(`INSERT INTO user_roles(user_id,role) VALUES ($1::uuid,'parent'),($2::uuid,'student'),($3::uuid,'parent')`, parent, student, other)
	link := insertID(`INSERT INTO parent_student_relationships(parent_user_id,student_user_id) VALUES($1::uuid,$2::uuid)`, parent, student)
	product := insertID(`INSERT INTO commerce_products(code,product_type,name,price_minor) VALUES($1,'package','discount fixture',1000)`, "P"+suffix)
	code := "D" + suffix
	discount := insertID(`INSERT INTO commerce_discount_codes(code,discount_type,fixed_minor,max_redemptions) VALUES($1,'fixed',100,1)`, code)
	exec(`INSERT INTO commerce_discount_scopes(discount_id,scope_type) VALUES($1::uuid,'all')`, discount)

	payments := commercerepo.New(db, checkoutAuditStub{})
	authority := orgrepo.New(db, nil)
	repo := NewWithApprovalGateways(db, authority, payments)
	create := func(key string) commerce.PaymentRequest {
		t.Helper()
		request, err := payments.CreatePaymentRequest(ctx, student, commerce.CheckoutCreate{ProductID: product, PaymentMethod: commerce.PaymentTransfer, DiscountCode: code, IdempotencyKey: key + suffix}, commerce.CheckoutPolicy{GatewayMode: commerce.GatewayManualReview, ProviderCode: "manual"}, commerce.RevenuePolicySnapshot{})
		if err != nil {
			t.Fatal(err)
		}
		return request
	}
	check := func(id, status, decision, redemption string, revision, reserved int) {
		t.Helper()
		var ok bool
		err := db.QueryRow(ctx, `SELECT p.status=$2 AND p.parent_approval_status=$3 AND d.status=$4 AND p.revision=$5 AND c.reserved_count=$6 AND c.redeemed_count=0
 FROM commerce_payment_requests p
 JOIN commerce_discount_redemptions d ON d.payment_request_id=p.id
 JOIN commerce_discount_codes c ON c.id=d.discount_id
 WHERE p.id=$1::uuid AND c.id=$7::uuid`, id, status, decision, redemption, revision, reserved, discount).Scan(&ok)
		if err != nil || !ok {
			t.Fatalf("expected %s/%s, %s at revision %d, reserved %d: %v", status, decision, redemption, revision, reserved, err)
		}
	}
	p := create("first-")
	check(p.ID, "pending", "pending", "reserved", 1, 1)
	failure := errors.New("injected failure after settlement")
	broken := NewWithApprovalGateways(db, authority, failAfterRelease{payments, failure})
	for _, tc := range []struct {
		repo     *Repository
		actor    string
		revision int
		want     error
	}{{repo, other, 1, parents.ErrForbidden}, {repo, parent, 2, ErrConflict}, {broken, parent, 1, failure}} {
		if _, err := tc.repo.DecideApproval(ctx, p.ID, tc.actor, "rejected", tc.revision); !errors.Is(err, tc.want) {
			t.Fatalf("decision error: %v, want %v", err, tc.want)
		}
		check(p.ID, "pending", "pending", "reserved", 1, 1)
	}
	exec(`UPDATE parent_student_relationships SET status='revoked' WHERE id=$1::uuid`, link)
	if _, err := repo.DecideApproval(ctx, p.ID, parent, "approved", 1); !errors.Is(err, parents.ErrForbidden) {
		t.Fatalf("revoked: %v", err)
	}
	check(p.ID, "pending", "pending", "reserved", 1, 1)
	exec(`UPDATE parent_student_relationships SET status='active' WHERE id=$1::uuid`, link)
	// Two concurrent decisions for one revision must have one winner.
	results := make(chan error, 2)
	for range 2 {
		go func() {
			_, err := repo.DecideApproval(ctx, p.ID, parent, "rejected", 1)
			results <- err
		}()
	}
	first, second := <-results, <-results
	if first != nil {
		first, second = second, first
	}
	if first != nil || !errors.Is(second, ErrConflict) {
		t.Fatalf("expected one rejection and one conflict: %v / %v", first, second)
	}
	check(p.ID, "rejected", "rejected", "released", 2, 0)

	// A retry must not consume the new reservation on the same capacity-one code.
	next := create("second-")
	if _, err := repo.DecideApproval(ctx, p.ID, parent, "rejected", 1); !errors.Is(err, ErrConflict) {
		t.Fatalf("retry: %v", err)
	}
	check(p.ID, "rejected", "rejected", "released", 2, 1)
	if _, err := repo.DecideApproval(ctx, next.ID, parent, "approved", 1); err != nil {
		t.Fatal(err)
	}
	check(next.ID, "pending", "approved", "reserved", 2, 1)
}
