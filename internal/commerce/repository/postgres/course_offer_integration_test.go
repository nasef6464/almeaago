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

type auditStub struct {
	events []operations.AuditEvent
}

func (a *auditStub) WriteTx(_ context.Context, _ pgx.Tx, e operations.AuditEvent) error {
	a.events = append(a.events, e)
	return nil
}

func TestUpsertCourseOfferLifecycleAndPreservedEntitlementPostgres(t *testing.T) {
	dsn := os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL")
	if dsn == "" && os.Getenv("ALMEAA_ISOLATED_POSTGRES") == "1" {
		dsn = os.Getenv("DATABASE_URL")
	}
	if dsn == "" {
		t.Skip("requires disposable local PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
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

	for _, sql := range []string{
		`CREATE TEMP TABLE courses(id uuid PRIMARY KEY,title text,description text,revision int NOT NULL DEFAULT 1)`,
		`CREATE TEMP TABLE commerce_products(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text UNIQUE,product_type text,name text,description text,status text,access_mode text,price_minor bigint,currency text,course_id uuid UNIQUE,is_visible boolean,revision int NOT NULL DEFAULT 1,created_by uuid,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now())`,
		`CREATE TEMP TABLE commerce_packages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid UNIQUE,package_kind text,seat_capacity int,validity_days int,updated_at timestamptz DEFAULT now())`,
		`CREATE TEMP TABLE commerce_package_items(package_id uuid,scope_type text,course_id uuid,path_id uuid,subject_id uuid,content_type text)`,
		`CREATE TEMP TABLE commerce_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),subject_type text,user_id uuid,product_id uuid REFERENCES commerce_products(id),status text)`,
		`INSERT INTO courses(id,title,description,revision) VALUES ('00000000-0000-4000-8000-000000000c01','Quant Course','Desc',3)`,
	} {
		if _, err := db.Exec(ctx, sql); err != nil {
			t.Fatalf("setup: %v", err)
		}
	}

	audit := &auditStub{}
	repo := New(db, audit)
	actor := "00000000-0000-4000-8000-000000000a01"
	courseID := "00000000-0000-4000-8000-000000000c01"
	rev3 := 3

	// 1. Stale revision rejected
	staleRev := 2
	if _, err := repo.UpsertCourseOffer(ctx, actor, courseID, commerce.CourseOfferWrite{
		AccessMode: commerce.AccessPaid, PriceMinor: 5000, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true, ExpectedCourseRevision: &staleRev,
	}); !errors.Is(err, commerce.ErrVersionConflict) {
		t.Fatalf("expected ErrVersionConflict for stale revision, got %v", err)
	}

	// 2. Missing course returns ErrNotFound
	if _, err := repo.UpsertCourseOffer(ctx, actor, "00000000-0000-4000-8000-000000000999", commerce.CourseOfferWrite{
		AccessMode: commerce.AccessPaid, PriceMinor: 5000, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true,
	}); !errors.Is(err, commerce.ErrNotFound) {
		t.Fatalf("expected ErrNotFound for missing course, got %v", err)
	}

	// 3. Create canonical 50 SAR offer
	created, err := repo.UpsertCourseOffer(ctx, actor, courseID, commerce.CourseOfferWrite{
		AccessMode: commerce.AccessPaid, PriceMinor: 5000, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true, ExpectedCourseRevision: &rev3,
	})
	if err != nil {
		t.Fatalf("UpsertCourseOffer create: %v", err)
	}
	if created.PriceMinor != 5000 || created.Currency != "SAR" || created.AccessMode != commerce.AccessPaid || created.Revision != 1 {
		t.Fatalf("unexpected created product: %+v", created)
	}

	// Attach entitlement to created product to prove updates preserve product ID & entitlements.
	if _, err := db.Exec(ctx, `INSERT INTO commerce_entitlements(subject_type,user_id,product_id,status) VALUES ('user','00000000-0000-4000-8000-000000000b01',$1::uuid,'active')`, created.ID); err != nil {
		t.Fatal(err)
	}

	// 4. Update paid -> free -> paid in place (same ProductID, revision increments, entitlement intact)
	updatedFree, err := repo.UpsertCourseOffer(ctx, actor, courseID, commerce.CourseOfferWrite{
		AccessMode: commerce.AccessFree, PriceMinor: 0, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true,
	})
	if err != nil {
		t.Fatalf("UpsertCourseOffer paid->free: %v", err)
	}
	if updatedFree.ID != created.ID || updatedFree.Revision != 2 || updatedFree.AccessMode != commerce.AccessFree || updatedFree.PriceMinor != 0 {
		t.Fatalf("unexpected updatedFree: %+v", updatedFree)
	}

	updatedPaid, err := repo.UpsertCourseOffer(ctx, actor, courseID, commerce.CourseOfferWrite{
		AccessMode: commerce.AccessPaid, PriceMinor: 7500, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true,
	})
	if err != nil {
		t.Fatalf("UpsertCourseOffer free->paid: %v", err)
	}
	if updatedPaid.ID != created.ID || updatedPaid.Revision != 3 || updatedPaid.PriceMinor != 7500 {
		t.Fatalf("unexpected updatedPaid: %+v", updatedPaid)
	}

	var entCount int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_entitlements WHERE product_id=$1::uuid AND status='active'`, created.ID).Scan(&entCount); err != nil || entCount != 1 {
		t.Fatalf("expected preserved entitlement count 1, got %d (%v)", entCount, err)
	}
	if len(audit.events) != 3 || audit.events[0].Action != "commerce.course_offer.create" || audit.events[1].Action != "commerce.course_offer.update" || audit.events[2].Action != "commerce.course_offer.update" {
		t.Fatalf("unexpected audit events: %+v", audit.events)
	}
}
