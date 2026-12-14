package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

// Student package slice: one active entitlement per student+package across
// access-code redemption and paid checkout, with scoped access reflection.
func TestStudentPackageSingleEntitlementPostgres(t *testing.T) {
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
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	repo := New(db, isolatedAuditStub{})
	suffix := fmt.Sprint(time.Now().UnixNano())
	var admin, student, other, path, subject string
	for _, row := range []struct {
		dst  *string
		name string
	}{{&admin, "admin"}, {&student, "student"}, {&other, "other"}} {
		if err := db.QueryRow(ctx, `INSERT INTO users(email,name,password_hash) VALUES($1,$2,'not-a-login') RETURNING id::text`, "pkg-"+row.name+suffix+"@example.invalid", row.name).Scan(row.dst); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.QueryRow(ctx, `INSERT INTO paths(code,name) VALUES($1,'مسار باقات') RETURNING id::text`, "SP"+suffix).Scan(&path); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'S','مادة باقات') RETURNING id::text`, path).Scan(&subject); err != nil {
		t.Fatal(err)
	}
	validity := 30
	product, err := repo.CreateProduct(ctx, admin, commerce.ProductWrite{
		Code: "SPKG" + suffix, ProductType: commerce.ProductPackage, Name: "باقة طالب تجريبية",
		Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 4900,
		Currency: "SAR", IsVisible: true,
		Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, ValidityDays: &validity,
			Items: []commerce.PackageItem{{ScopeType: commerce.ScopeSubject, SubjectID: subject, ContentType: commerce.ContentBanks}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC().Add(-time.Hour)
	expires := now.AddDate(0, 1, 0)
	codes := make([]string, 0, 2)
	for i := 0; i < 2; i++ {
		code := fmt.Sprintf("SPKG-%s-%d", suffix, i)
		if _, err := repo.CreateAccessCode(ctx, admin, commerce.AccessCodeCreate{
			Code: code, ProductID: product.ID, MaxUses: 5, StartsAt: &now, ExpiresAt: expires,
		}); err != nil {
			t.Fatal(err)
		}
		codes = append(codes, code)
	}
	access := func(user string) bool {
		t.Helper()
		d, e := repo.ResolveScopedAccess(ctx, user, nil, path, subject, "", commerce.ContentBanks, true)
		if e != nil {
			t.Fatal(e)
		}
		return d.Allowed
	}
	active := func() int {
		t.Helper()
		var n int
		if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_entitlements WHERE user_id=$1::uuid AND product_id=$2::uuid AND status='active' AND starts_at<=now() AND (expires_at IS NULL OR expires_at>now())`, student, product.ID).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if access(student) {
		t.Fatal("paid content must be locked before redemption")
	}
	first, err := repo.RedeemAccessCode(ctx, student, nil, codes[0])
	if err != nil {
		t.Fatal(err)
	}
	if !access(student) || access(other) || active() != 1 {
		t.Fatalf("after redeem access=%v other=%v active=%d", access(student), access(other), active())
	}
	// Replaying the same code returns the same entitlement.
	replay, err := repo.RedeemAccessCode(ctx, student, nil, codes[0])
	if err != nil || replay.Entitlement.ID != first.Entitlement.ID || active() != 1 {
		t.Fatalf("same-code replay: %+v %v active=%d", replay, err, active())
	}
	// A second code for the same package must not stack or consume a use.
	if _, err := repo.RedeemAccessCode(ctx, student, nil, codes[1]); !errors.Is(err, commerce.ErrDuplicateEntitlement) {
		t.Fatalf("second code: got %v, want ErrDuplicateEntitlement", err)
	}
	var uses int
	if err := db.QueryRow(ctx, `SELECT current_uses FROM commerce_access_codes WHERE code=$1`, codes[1]).Scan(&uses); err != nil || uses != 0 {
		t.Fatalf("second code uses=%d err=%v, want 0", uses, err)
	}
	if active() != 1 {
		t.Fatalf("active=%d after second code", active())
	}
	// A paid checkout for an already-owned package must not stack either.
	request, err := repo.CreatePaymentRequest(ctx, student, commerce.CheckoutCreate{
		ProductID: product.ID, PaymentMethod: commerce.PaymentTransfer, IdempotencyKey: "spkg-" + suffix,
	}, commerce.CheckoutPolicy{GatewayMode: commerce.GatewayManualReview, ProviderCode: "manual"}, commerce.RevenuePolicySnapshot{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := repo.ReviewPaymentRequest(ctx, admin, request.ID, commerce.PaymentReview{
		ExpectedRevision: request.Revision, Status: commerce.PaymentPaid, ApprovalEvidence: "isolated test",
	}); !errors.Is(err, commerce.ErrDuplicateEntitlement) {
		t.Fatalf("paid duplicate checkout: got %v, want ErrDuplicateEntitlement", err)
	}
	if active() != 1 || !access(student) || access(other) {
		t.Fatalf("final active=%d access=%v other=%v", active(), access(student), access(other))
	}
}

// School route: an uncapped school grant opens the path package for every
// active member of that school only; a school-bound code redeems only for a
// member of its school; neither stacks a second active entitlement.
func TestSchoolPackageAccessAndCodePostgres(t *testing.T) {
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
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	repo := New(db, isolatedAuditStub{})
	suffix := fmt.Sprint(time.Now().UnixNano())
	var admin, member, outsider, individual, schoolA, schoolB, path, subject string
	for _, row := range []struct {
		dst  *string
		name string
	}{{&admin, "admin"}, {&member, "member"}, {&outsider, "outsider"}, {&individual, "individual"}} {
		if err := db.QueryRow(ctx, `INSERT INTO users(email,name,password_hash) VALUES($1,$2,'not-a-login') RETURNING id::text`, "schpkg-"+row.name+suffix+"@example.invalid", row.name).Scan(row.dst); err != nil {
			t.Fatal(err)
		}
	}
	for _, row := range []struct {
		dst  *string
		code string
	}{{&schoolA, "SPA"}, {&schoolB, "SPB"}} {
		if err := db.QueryRow(ctx, `INSERT INTO schools(code,name,status) VALUES($1,$2,'active') RETURNING id::text`, row.code+suffix, row.code).Scan(row.dst); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.QueryRow(ctx, `INSERT INTO paths(code,name) VALUES($1,'مسار قدرات') RETURNING id::text`, "QDR"+suffix).Scan(&path); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'V','لفظي') RETURNING id::text`, path).Scan(&subject); err != nil {
		t.Fatal(err)
	}
	validity := 90
	product, err := repo.CreateProduct(ctx, admin, commerce.ProductWrite{
		Code: "SCHPKG" + suffix, ProductType: commerce.ProductPackage, Name: "باقة مسار مدرسة",
		Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 19900,
		Currency: "SAR", IsVisible: false,
		Package: &commerce.PackageWrite{PackageKind: commerce.PackageSchool, ValidityDays: &validity,
			Items: []commerce.PackageItem{{ScopeType: commerce.ScopePath, PathID: path}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	access := func(user string, schools []string) bool {
		t.Helper()
		d, e := repo.ResolveScopedAccess(ctx, user, schools, path, subject, "", commerce.ContentBanks, true)
		if e != nil {
			t.Fatal(e)
		}
		return d.Allowed
	}
	if access(member, []string{schoolA}) {
		t.Fatal("locked before school grant")
	}
	grant := commerce.EntitlementGrant{SubjectType: commerce.SubjectSchool, SchoolID: schoolA, ProductID: product.ID, IdempotencyKey: "school-pkg:" + suffix}
	if _, err := repo.GrantEntitlement(ctx, admin, grant); err != nil {
		t.Fatal(err)
	}
	if !access(member, []string{schoolA}) {
		t.Fatal("school member must inherit opened path package")
	}
	if access(outsider, []string{schoolB}) || access(individual, nil) || access(member, []string{schoolB}) {
		t.Fatal("other school / individual / wrong membership must stay locked")
	}
	summary, err := repo.ResolveStudentAccessSummary(ctx, member, []string{schoolA})
	if err != nil || len(summary.SchoolAllowedPaths) != 1 || summary.SchoolAllowedPaths[0] != path {
		t.Fatalf("school summary: %+v %v", summary, err)
	}
	// Duplicate school grant with a fresh key is rejected.
	grant.IdempotencyKey = "school-pkg-2:" + suffix
	if _, err := repo.GrantEntitlement(ctx, admin, grant); !errors.Is(err, commerce.ErrDuplicateEntitlement) {
		t.Fatalf("duplicate school grant: %v", err)
	}
	// School-bound code: outsider cannot redeem; member can, once.
	now := time.Now().UTC().Add(-time.Hour)
	expires := now.AddDate(0, 3, 0)
	code := "SCHOOL-CODE-" + suffix
	if _, err := repo.CreateAccessCode(ctx, admin, commerce.AccessCodeCreate{
		Code: code, ProductID: product.ID, SchoolID: schoolA, MaxUses: 10, StartsAt: &now, ExpiresAt: expires,
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.RedeemAccessCode(ctx, outsider, []string{schoolB}, code); err == nil {
		t.Fatal("other-school student must not redeem school code")
	}
	if _, err := repo.RedeemAccessCode(ctx, individual, nil, code); err == nil {
		t.Fatal("individual must not redeem school code")
	}
	if _, err := repo.RedeemAccessCode(ctx, member, []string{schoolA}, code); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.RedeemAccessCode(ctx, member, []string{schoolA}, code); err != nil {
		t.Fatalf("same school code replay must be idempotent: %v", err)
	}
	var userGrants int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_entitlements WHERE user_id=$1::uuid AND product_id=$2::uuid AND status='active'`, member, product.ID).Scan(&userGrants); err != nil || userGrants != 1 {
		t.Fatalf("member user entitlements=%d err=%v", userGrants, err)
	}
}
