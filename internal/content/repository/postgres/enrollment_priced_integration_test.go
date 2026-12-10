package postgres

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Runs only with an explicitly isolated test DB; fixtures are TEMP tables.
func TestEnrollFreeCourseRefusesCourseWithEditorPriceAndNoProduct(t *testing.T) {
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("isolated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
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
		`CREATE TEMP TABLE courses(id uuid PRIMARY KEY,title text,is_published boolean,is_visible boolean,workflow_status text,presentation jsonb)`,
		`CREATE TEMP TABLE commerce_products(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text UNIQUE,product_type text,name text,description text,status text,access_mode text,price_minor int,currency text,course_id uuid,is_visible boolean,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now())`,
		`CREATE TEMP TABLE commerce_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),subject_type text,user_id uuid,product_id uuid,source_type text,source_id text,status text,starts_at timestamptz,expires_at timestamptz,idempotency_key text UNIQUE,metadata jsonb,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now())`,
		`INSERT INTO courses VALUES ('00000000-0000-4000-8000-0000000000a1','priced',true,true,'approved','{"price": 150}'),('00000000-0000-4000-8000-0000000000a2','unpriced',true,true,'approved','{}')`,
	} {
		if _, err := db.Exec(ctx, sql); err != nil {
			t.Fatalf("setup: %v", err)
		}
	}
	repo := New(db, nil)
	user := "00000000-0000-4000-8000-0000000000b1"
	if _, err := repo.EnrollFreeCourse(ctx, user, "00000000-0000-4000-8000-0000000000a1"); !errors.Is(err, ErrCoursePurchaseRequired) {
		t.Fatalf("priced course without a product must be refused, got %v", err)
	}
	var n int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_products`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("refused enrollment must not create a product (n=%d err=%v)", n, err)
	}
	if resp, err := repo.EnrollFreeCourse(ctx, user, "00000000-0000-4000-8000-0000000000a2"); err != nil || !resp.Enrolled {
		t.Fatalf("unpriced course keeps the free path: %+v %v", resp, err)
	}
}
