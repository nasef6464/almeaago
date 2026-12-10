package postgres

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
)

// This regression requires a dedicated synthetic database. All fixture tables
// are temporary and scoped to the single test connection.
func TestEnrollFreeCoursePreservesPriorEntitlementPostgres(t *testing.T) {
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("isolated PostgreSQL required")
	}
	const course = "00000000-0000-4000-8000-0000000000a1"
	const user = "00000000-0000-4000-8000-0000000000b1"
	const product = "00000000-0000-4000-8000-0000000000c1"
	for _, scenario := range []string{"revoked", "expired", "future"} {
		t.Run(scenario, func(t *testing.T) {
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
				`CREATE TEMP TABLE commerce_products(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text UNIQUE,product_type text,name text,description text,status text,access_mode text,price_minor bigint,currency text,course_id uuid,is_visible boolean,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now())`,
				`CREATE TEMP TABLE commerce_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),subject_type text,user_id uuid,product_id uuid,source_type text,source_id text,status text,starts_at timestamptz,expires_at timestamptz,revoked_at timestamptz,idempotency_key text UNIQUE,metadata jsonb,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),CHECK ((status='revoked')=(revoked_at IS NOT NULL)))`,
			} {
				if _, err = db.Exec(ctx, sql); err != nil {
					t.Fatal(err)
				}
			}
			if _, err = db.Exec(ctx, `INSERT INTO courses VALUES ($1,'synthetic',true,true,'approved','{}')`, course); err != nil {
				t.Fatal(err)
			}
			if _, err = db.Exec(ctx, `INSERT INTO commerce_products(id,code,product_type,name,status,access_mode,price_minor,currency,course_id,is_visible) VALUES ($1,'synthetic','course','synthetic','active','free',0,'SAR',$2,true)`, product, course); err != nil {
				t.Fatal(err)
			}
			key := "free_enrollment:" + user + ":" + course
			if _, err = db.Exec(ctx, `INSERT INTO commerce_entitlements(subject_type,user_id,product_id,source_type,source_id,status,starts_at,expires_at,revoked_at,idempotency_key,updated_at) VALUES ('user',$1,$2,'free_enrollment',$3,CASE WHEN $4='future' THEN 'active' ELSE $4 END,CASE WHEN $4='future' THEN now()+interval '1 day' ELSE now()-interval '2 days' END,CASE WHEN $4='expired' THEN now()-interval '1 day' ELSE NULL END,CASE WHEN $4='revoked' THEN now()-interval '1 hour' ELSE NULL END,$5,'2020-01-01T00:00:00Z')`, user, product, course, scenario, key); err != nil {
				t.Fatal(err)
			}
			response, err := New(db, nil).EnrollFreeCourse(ctx, user, course)
			if !errors.Is(err, contentapp.ErrForbidden) || response.Enrolled || response.Success {
				t.Fatalf("must refuse inactive prior grant: %+v %v", response, err)
			}
			var n int
			var unchanged bool
			if err = db.QueryRow(ctx, `SELECT count(*),bool_and(updated_at='2020-01-01T00:00:00Z'::timestamptz AND status=CASE WHEN $1='future' THEN 'active' ELSE $1 END) FROM commerce_entitlements`, scenario).Scan(&n, &unchanged); err != nil || n != 1 || !unchanged {
				t.Fatalf("ledger changed: %d %v %v", n, unchanged, err)
			}
		})
	}
}
