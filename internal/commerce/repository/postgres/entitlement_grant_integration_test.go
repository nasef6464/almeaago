package postgres

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

type grantAudit struct{}

func (grantAudit) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error { return nil }

// Regression: a manual package grant must expire after the package validity
// period, and a second overlapping active grant for the same user and
// product must be rejected instead of stacking entitlements.
func TestGrantEntitlementExpiryAndDuplicatePostgres(t *testing.T) {
	dsn := os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires a disposable PostgreSQL with all migrations")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("loopback database required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, grantAudit{})

	var actor, student, product string
	row := func(dst *string, sql string, args ...any) {
		t.Helper()
		if err := db.QueryRow(ctx, sql, args...).Scan(dst); err != nil {
			t.Fatal(err)
		}
	}
	row(&actor, `INSERT INTO users(email,name,password_hash) VALUES('grant-admin-'||uuidv7()||'@test.invalid','Grant admin','unusable-fixture') RETURNING id::text`)
	row(&student, `INSERT INTO users(email,name,password_hash) VALUES('grant-student-'||uuidv7()||'@test.invalid','Grant student','unusable-fixture') RETURNING id::text`)
	row(&product, `INSERT INTO commerce_products(code,product_type,name,status,access_mode,price_minor,currency,is_visible)
		VALUES('grant-pkg-'||uuidv7(),'package','Monthly package','active','paid',1000,'SAR',true) RETURNING id::text`)
	if _, err := db.Exec(ctx, `INSERT INTO commerce_packages(product_id,package_kind,validity_days) VALUES($1::uuid,'bundle',30)`, product); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		defer db.Close()
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		for _, stmt := range []struct {
			sql string
			arg string
		}{
			{`DELETE FROM commerce_entitlements WHERE product_id=$1::uuid`, product},
			{`DELETE FROM commerce_packages WHERE product_id=$1::uuid`, product},
			{`DELETE FROM commerce_products WHERE id=$1::uuid`, product},
			{`DELETE FROM users WHERE id=$1::uuid`, student},
			{`DELETE FROM users WHERE id=$1::uuid`, actor},
		} {
			if _, err := db.Exec(cleanupCtx, stmt.sql, stmt.arg); err != nil {
				t.Errorf("cleanup %s: %v", stmt.sql, err)
			}
		}
	})

	starts := time.Now().UTC().Truncate(time.Second)
	grant := commerce.EntitlementGrant{
		SubjectType:    commerce.SubjectUser,
		UserID:         student,
		ProductID:      product,
		StartsAt:       &starts,
		IdempotencyKey: "grant-test:1:" + product,
	}
	first, err := repo.GrantEntitlement(ctx, actor, grant)
	if err != nil {
		t.Fatal(err)
	}
	if first.ExpiresAt == nil {
		t.Fatal("monthly package grant must set expires_at from validity_days")
	}
	if want := starts.AddDate(0, 0, 30); !first.ExpiresAt.Equal(want) {
		t.Fatalf("expires_at = %v, want %v", first.ExpiresAt, want)
	}

	// Same idempotency key replays the same grant.
	replay, err := repo.GrantEntitlement(ctx, actor, grant)
	if err != nil || replay.ID != first.ID {
		t.Fatalf("idempotent replay: %+v %v", replay, err)
	}

	// A second grant with a fresh key overlaps the active one: reject.
	second := grant
	second.IdempotencyKey = "grant-test:2:" + product
	if _, err := repo.GrantEntitlement(ctx, actor, second); !errors.Is(err, commerce.ErrDuplicateEntitlement) {
		t.Fatalf("duplicate active grant: got %v, want ErrDuplicateEntitlement", err)
	}
	var count int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_entitlements WHERE product_id=$1::uuid AND user_id=$2::uuid AND status='active'`, product, student).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 1 {
		t.Fatalf("active entitlements = %d, want 1", count)
	}

	// After revoking, a new grant is allowed again.
	if _, err := repo.RevokeEntitlement(ctx, actor, first.ID, first.Revision, "test revoke"); err != nil {
		t.Fatal(err)
	}
	third := grant
	third.IdempotencyKey = "grant-test:3:" + product
	if _, err := repo.GrantEntitlement(ctx, actor, third); err != nil {
		t.Fatalf("grant after revoke must succeed: %v", err)
	}
}
