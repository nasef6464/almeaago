package postgres

import (
	"context"
	"net"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestSchoolGrantRecordPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated local DATABASE_URL required")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() || len(cfg.ConnConfig.Fallbacks) != 0 {
		t.Fatal("isolated loopback database required")
	}
	cfg.MaxConns = 1
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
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
	exec(`CREATE TEMP TABLE commerce_entitlements (subject_type text, school_id uuid, product_id uuid, status text, starts_at timestamptz, expires_at timestamptz)`)
	const school = "018f0000-0000-7000-8000-000000000410"
	const other = "018f0000-0000-7000-8000-000000000411"
	const product = "018f0000-0000-7000-8000-000000000412"
	const otherProduct = "018f0000-0000-7000-8000-000000000413"
	exec(`INSERT INTO commerce_entitlements SELECT 'school',$1::uuid,$2::uuid,'revoked',now()-interval '1 day',NULL FROM generate_series(1,250)`, school, product)
	exec(`INSERT INTO commerce_entitlements VALUES('school',$1,$2,'active',now()-interval '1 day',now()-interval '1 second'),('school',$3,$2,'active',now(),NULL),('school',$1,$4,'active',now(),NULL),('user',$1,$2,'active',now(),NULL)`, school, product, other, otherProduct)
	repo := New(db, nil)
	check := func(want bool) {
		t.Helper()
		got, err := repo.HasCurrentStoredSchoolGrant(ctx, school, product)
		if err != nil || got != want {
			t.Fatalf("record=%v want=%v err=%v", got, want, err)
		}
	}
	check(false)
	exec(`INSERT INTO commerce_entitlements VALUES('school',$1,$2,'active',now()+interval '2 days',now()+interval '3 days')`, school, product)
	check(true)
	exec(`UPDATE commerce_entitlements SET status='revoked' WHERE school_id=$1 AND product_id=$2 AND starts_at>now()`, school, product)
	check(false)
	exec(`INSERT INTO commerce_entitlements VALUES('school',$1,$2,'active',now()-interval '1 day',NULL)`, school, product)
	check(true)
	t.Log("ACTUAL_SCHOOL_GRANT_RECORD_PREDICATE")
}
