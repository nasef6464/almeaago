package postgres

import (
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"net"
	"os"
	"testing"
	"time"
)

func TestSchoolAccessCodesSummaryPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated loopback DATABASE_URL required")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() || len(cfg.ConnConfig.Fallbacks) != 0 {
		t.Fatal("isolated loopback PostgreSQL required")
	}
	cfg.MaxConns = 1
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	const school = "018f0000-0000-7000-8000-000000000410"
	const other = "018f0000-0000-7000-8000-000000000411"
	const empty = "018f0000-0000-7000-8000-000000000412"
	exec(`CREATE TEMP TABLE commerce_access_codes(school_id uuid,status text,starts_at timestamptz,expires_at timestamptz,current_uses int,max_uses int)`)
	exec(`INSERT INTO commerce_access_codes SELECT $1::uuid,'active',now()-interval '1 day',now()+interval '1 day',1,5 FROM generate_series(1,28)`, school)
	exec(`INSERT INTO commerce_access_codes VALUES
 ($1,'active',now()-interval '2 days',now()-interval '1 day',2,5),
 ($1,'active',now()+interval '1 day',now()+interval '2 days',0,5),
 ($1,'active',now()-interval '1 day',now()+interval '1 day',5,5),
 ($1,'paused',now()-interval '1 day',now()+interval '1 day',3,5),
 ($1,'archived',now()-interval '1 day',now()+interval '1 day',4,5),
 ($2,'active',now()-interval '1 day',now()+interval '1 day',1,5),
 (NULL,'active',now()-interval '1 day',now()+interval '1 day',1,5)`, school, other)
	r := New(db, nil)
	before := time.Now().Add(-time.Second)
	got, err := r.SchoolAccessCodesSummary(ctx, school)
	if err != nil || got.SchoolID != school || got.TotalCodes != 33 || got.AvailableCodes != 28 || got.TotalRegisteredUses != 42 || got.AsOf.Before(before) || got.AsOf.After(time.Now().Add(time.Second)) {
		t.Fatalf("summary %+v err=%v", got, err)
	}
	zero, err := r.SchoolAccessCodesSummary(ctx, empty)
	if err != nil || zero.SchoolID != empty || zero.TotalCodes != 0 || zero.AvailableCodes != 0 || zero.TotalRegisteredUses != 0 || zero.AsOf.IsZero() {
		t.Fatalf("empty %+v err=%v", zero, err)
	}
	t.Log("ACTUAL_SCHOOL_ACCESS_CODES_SUMMARY")
}
