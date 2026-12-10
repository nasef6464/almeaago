package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Regression candidate against #404 at 5f5ee3bc. Only synthetic TEMP tables
// in an explicitly isolated PostgreSQL database. This is not a race test.
func TestEnrollFreeCourseRequiresEffectiveFreeOfferPostgres(t *testing.T) {
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("isolated PostgreSQL required")
	}
	const courseID = "00000000-0000-4000-8000-0000000000a1"
	const userID = "00000000-0000-4000-8000-0000000000b1"
	const productID = "00000000-0000-4000-8000-0000000000c1"
	for _, tc := range []struct {
		name    string
		status  string
		visible bool
		mode    string
		price   int64
		allow   bool
	}{
		{"active_visible_free", "active", true, "free", 0, true},
		{"active_visible_paid", "active", true, "paid", 5000, false},
		{"active_hidden_free", "active", false, "free", 0, false},
		{"inactive_paid_canonical_code", "inactive", true, "paid", 5000, false},
		{"archived_paid_canonical_code", "archived", true, "paid", 5000, false},
		{"active_visible_paid_zero", "active", true, "paid", 0, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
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
				`CREATE TEMP TABLE commerce_products(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text UNIQUE,product_type text,name text,description text,status text,access_mode text,price_minor bigint,currency text,course_id uuid,is_visible boolean,revision integer DEFAULT 1,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now())`,
				`CREATE UNIQUE INDEX ON commerce_products(course_id) WHERE course_id IS NOT NULL`,
				`CREATE TEMP TABLE commerce_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),subject_type text,user_id uuid,product_id uuid,source_type text,source_id text,status text,starts_at timestamptz,expires_at timestamptz,idempotency_key text UNIQUE,metadata jsonb,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now())`,
			} {
				if _, err := db.Exec(ctx, sql); err != nil {
					t.Fatal(err)
				}
			}
			if _, err := db.Exec(ctx, `INSERT INTO courses VALUES ($1,'synthetic',true,true,'approved','{}')`, courseID); err != nil {
				t.Fatal(err)
			}
			if _, err := db.Exec(ctx, `INSERT INTO commerce_products (id,code,product_type,name,status,access_mode,price_minor,currency,course_id,is_visible,updated_at) VALUES ($1,$2,'course','synthetic',$3,$4,$5,'SAR',$6,$7,'2020-01-01T00:00:00Z')`, productID, "course_"+courseID, tc.status, tc.mode, tc.price, courseID, tc.visible); err != nil {
				t.Fatal(err)
			}
			repo := New(db, nil)
			resp, enrollmentErr := repo.EnrollFreeCourse(ctx, userID, courseID)
			if tc.allow {
				if enrollmentErr != nil || !resp.Enrolled {
					t.Errorf("effective free offer must allow enrollment: %+v %v", resp, enrollmentErr)
				}
				again, err := repo.EnrollFreeCourse(ctx, userID, courseID)
				if err != nil || !again.Enrolled || !again.AlreadyEnrolled {
					t.Errorf("repeat enrollment must be idempotent: %+v %v", again, err)
				}
			} else if enrollmentErr == nil || resp.Enrolled {
				t.Errorf("non-free/unavailable offer must fail closed: %+v %v", resp, enrollmentErr)
			}
			var n int
			if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_entitlements`).Scan(&n); err != nil {
				t.Fatal(err)
			}
			want := 0
			if tc.allow {
				want = 1
			}
			if n != want {
				t.Errorf("entitlement count=%d, want %d", n, want)
			}
			var count int
			if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_products`).Scan(&count); err != nil || count != 1 {
				t.Fatalf("product count=%d err=%v", count, err)
			}
			var unchanged bool
			if err := db.QueryRow(ctx, `SELECT status=$2 AND access_mode=$3 AND price_minor=$4 AND is_visible=$5 AND revision=1 AND updated_at='2020-01-01T00:00:00Z'::timestamptz FROM commerce_products WHERE id=$1`, productID, tc.status, tc.mode, tc.price, tc.visible).Scan(&unchanged); err != nil || !unchanged {
				t.Errorf("enrollment must not mutate canonical pricing offer: unchanged=%v err=%v", unchanged, err)
			}
		})
	}
}
