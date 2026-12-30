package postgres

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	orgrepo "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

// A genuinely observed membership can go stale before the separate Commerce
// transaction begins. A new seat must not be granted from that old projection.
func TestSchoolSeatRejectsStaleMembershipPostgres(t *testing.T) {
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
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	suffix := fmt.Sprint(time.Now().UnixNano())
	id := func(query string, args ...any) string {
		t.Helper()
		var v string
		if err := db.QueryRow(ctx, query, args...).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	admin := id(`INSERT INTO users(email,name,password_hash,status) VALUES($1,'seat admin','not-a-login','active') RETURNING id::text`, "seat-admin-"+suffix+"@example.invalid")
	student := id(`INSERT INTO users(email,name,password_hash,status) VALUES($1,'seat student','not-a-login','active') RETURNING id::text`, "seat-student-"+suffix+"@example.invalid")
	school := id(`INSERT INTO schools(code,name,status) VALUES($1,'seat school','active') RETURNING id::text`, "SEATFENCE-"+suffix)
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$2,'student','active')`, school, student)
	path := id(`INSERT INTO paths(code,name) VALUES($1,'seat path') RETURNING id::text`, "SEATFENCE-"+suffix)
	org := orgrepo.New(db, nil)
	repo := New(db, isolatedAuditStub{}, org)
	capacity := 2
	product, err := repo.CreateProduct(ctx, admin, commerce.ProductWrite{Code: "SEATFENCE-" + suffix, ProductType: commerce.ProductPackage, Name: "seat package", Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 100, Currency: "SAR", Package: &commerce.PackageWrite{PackageKind: commerce.PackageSchool, SeatCapacity: &capacity, Items: []commerce.PackageItem{{ScopeType: commerce.ScopePath, PathID: path, ContentType: commerce.ContentAll}}}})
	if err != nil {
		t.Fatal(err)
	}
	starts := time.Now().Add(-time.Minute)
	grant, err := repo.GrantEntitlement(ctx, admin, commerce.EntitlementGrant{SubjectType: commerce.SubjectSchool, SchoolID: school, ProductID: product.ID, StartsAt: &starts, IdempotencyKey: "seat-fence-" + suffix})
	if err != nil {
		t.Fatal(err)
	}
	stale, err := org.ActiveSchoolIDsForUser(ctx, student)
	if err != nil || len(stale) != 1 || stale[0] != school {
		t.Fatalf("initial membership %+v %v", stale, err)
	}
	exec(`UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2`, school, student)
	if seat, err := repo.AssignSchoolSeat(ctx, admin, grant.ID, student, stale); !errors.Is(err, commerce.ErrConflict) {
		t.Fatalf("stale membership accepted: seat=%+v err=%v", seat, err)
	}
	var count int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_school_seat_assignments WHERE school_entitlement_id=$1`, grant.ID).Scan(&count); err != nil || count != 0 {
		t.Fatalf("stale allocation changed records %d %v", count, err)
	}
	exec(`UPDATE school_memberships SET status='active' WHERE school_id=$1 AND user_id=$2`, school, student)
	exec(`UPDATE users SET status='disabled' WHERE id=$1`, student)
	if _, err := repo.AssignSchoolSeat(ctx, admin, grant.ID, student, stale); !errors.Is(err, commerce.ErrConflict) {
		t.Fatalf("inactive user allocation: %v", err)
	}
	exec(`UPDATE users SET status='active' WHERE id=$1`, student)
	exec(`UPDATE schools SET status='suspended' WHERE id=$1`, school)
	if _, err := repo.AssignSchoolSeat(ctx, admin, grant.ID, student, stale); !errors.Is(err, commerce.ErrConflict) {
		t.Fatalf("inactive school allocation: %v", err)
	}
	exec(`UPDATE schools SET status='active' WHERE id=$1`, school)
	seat, err := repo.AssignSchoolSeat(ctx, admin, grant.ID, student, stale)
	if err != nil || seat.ID == "" {
		t.Fatalf("active member denied: %+v %v", seat, err)
	}
	again, err := repo.AssignSchoolSeat(ctx, admin, grant.ID, student, stale)
	if err != nil || again.ID != seat.ID {
		t.Fatalf("active replay differs: %+v %v", again, err)
	}
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_school_seat_assignments WHERE school_entitlement_id=$1`, grant.ID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("replay changed seat count %d %v", count, err)
	}

	// The transaction-owned fence retains the row locks through commit.
	fence, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer fence.Rollback(ctx)
	if ok, err := org.LockActiveSchoolMemberForCommerceTx(ctx, fence, school, student); !ok || err != nil {
		t.Fatalf("fence: %v %v", ok, err)
	}
	changes := []struct {
		q    string
		args []any
	}{
		{`UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2`, []any{school, student}},
		{`UPDATE users SET status='disabled' WHERE id=$1`, []any{student}},
		{`UPDATE schools SET status='suspended' WHERE id=$1`, []any{school}},
	}
	for _, change := range changes {
		other, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := other.Exec(ctx, `SET LOCAL lock_timeout='100ms'`); err != nil {
			other.Rollback(ctx)
			t.Fatal(err)
		}
		_, err = other.Exec(ctx, change.q, change.args...)
		other.Rollback(ctx)
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "55P03" {
			t.Fatalf("lifecycle lock was not retained: %v", err)
		}
	}
	if err := fence.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	exec(changes[0].q, changes[0].args...)

}
