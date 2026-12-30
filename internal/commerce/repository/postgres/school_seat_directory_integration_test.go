package postgres

import (
	"context"
	"fmt"
	"net"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestSchoolSeatDirectoryPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated DATABASE_URL required")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() {
		t.Fatal("isolated loopback PostgreSQL required")
	}
	cfg.MaxConns = 1
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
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
	exec(`CREATE TEMP TABLE users(id uuid PRIMARY KEY,name text);
 CREATE TEMP TABLE commerce_school_seat_assignments(id uuid PRIMARY KEY,school_entitlement_id uuid,user_id uuid,user_entitlement_id uuid,status text,revision int,revoked_at timestamptz,revoke_reason text,created_at timestamptz,updated_at timestamptz)`)
	id := func(n int) string { return fmt.Sprintf("bc000000-0000-4000-8000-%012d", n) }
	ent, other := id(1), id(2)
	for i := 1; i <= 53; i++ {
		uid := id(100 + i)
		if i != 52 {
			exec(`INSERT INTO users VALUES($1,$2)`, uid, fmt.Sprintf("طالب مقعد %d", i))
		}
		schoolEnt := ent
		if i == 53 {
			schoolEnt = other
		}
		exec(`INSERT INTO commerce_school_seat_assignments VALUES($1,$2,$3,$4,'active',1,NULL,'',now()+make_interval(secs=>$5),now())`, id(200+i), schoolEnt, uid, id(300+i), i)
	}
	repo := New(db, nil)
	first, err := repo.ListSchoolSeats(ctx, ent, 1, 50)
	if err != nil || len(first.Items) != 50 || !first.HasMore {
		t.Fatalf("first page %+v %v", first, err)
	}
	second, err := repo.ListSchoolSeats(ctx, ent, 2, 50)
	if err != nil || len(second.Items) != 2 || second.HasMore {
		t.Fatalf("second page %+v %v", second, err)
	}
	seen := map[string]bool{}
	named, unavailable := 0, 0
	for _, page := range append(first.Items, second.Items...) {
		if page.SchoolEntitlementID != ent || seen[page.ID] {
			t.Fatalf("wrong scope/repeated seat %+v", page)
		}
		seen[page.ID] = true
		if page.UserID == id(152) {
			if page.UserName != "" {
				t.Fatalf("unavailable name guessed %+v", page)
			}
			unavailable++
		} else {
			if page.UserName == "" {
				t.Fatalf("known name missed %+v", page)
			}
			named++
		}
	}
	if len(seen) != 52 || named != 51 || unavailable != 1 {
		t.Fatalf("wrong directory counts %d %d %d", len(seen), named, unavailable)
	}
	if second.Items[0].UserName != "طالب مقعد 2" || second.Items[1].UserName != "طالب مقعد 1" {
		t.Fatalf("bad page order or names %+v", second.Items)
	}
	empty, err := repo.ListSchoolSeats(ctx, id(999), 1, 50)
	if err != nil || empty.Items == nil || len(empty.Items) != 0 || empty.HasMore {
		t.Fatalf("empty %+v %v", empty, err)
	}
	read, err := scanSchoolSeat(db.QueryRow(ctx, schoolSeatSelect+` WHERE id=$1::uuid`, id(201)))
	if err != nil || read.UserName != "" {
		t.Fatalf("ordinary projection contains name %+v %v", read, err)
	}
}
