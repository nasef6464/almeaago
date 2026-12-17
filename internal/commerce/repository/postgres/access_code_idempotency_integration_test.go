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

// Requires a dedicated disposable database with all migrations already applied.
func TestAccessCodeIdempotentRedemptionPostgres(t *testing.T) {
	url := os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("dedicated COMMERCE_JOURNEY_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	db, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	suffix := fmt.Sprint(time.Now().UnixNano())
	var admin, student, other string
	for _, row := range []struct {
		target *string
		name   string
	}{{&admin, "access-admin"}, {&student, "access-student"}, {&other, "access-other"}} {
		if err := db.QueryRow(ctx, `INSERT INTO users(email,name,password_hash) VALUES($1,$2,'not-a-login') RETURNING id::text`, row.name+suffix+"@example.invalid", row.name).Scan(row.target); err != nil {
			t.Fatal(err)
		}
	}
	var path, subject string
	if err := db.QueryRow(ctx, `INSERT INTO paths(code,name) VALUES($1,'مسار اختبار التفعيل') RETURNING id::text`, "PA"+suffix).Scan(&path); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'SA','مادة اختبار التفعيل') RETURNING id::text`, path).Scan(&subject); err != nil {
		t.Fatal(err)
	}
	repo := New(db, isolatedAuditStub{})
	product, err := repo.CreateProduct(ctx, admin, commerce.ProductWrite{Code: "AC" + suffix, ProductType: commerce.ProductPackage, Name: "باقة اختبار التفعيل", Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 1000, Currency: "SAR", IsVisible: true, Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeSubject, SubjectID: subject, ContentType: commerce.ContentBanks}}}})
	if err != nil {
		t.Fatal(err)
	}
	startsAt := time.Now().UTC().Add(-time.Minute)
	code, err := repo.CreateAccessCode(ctx, admin, commerce.AccessCodeCreate{Code: "AC" + suffix, ProductID: product.ID, MaxUses: 1, StartsAt: &startsAt, ExpiresAt: time.Now().UTC().Add(time.Hour)})
	if err != nil {
		t.Fatal(err)
	}
	first, err := repo.RedeemAccessCode(ctx, student, nil, code.Code)
	if err != nil || first.AlreadyRedeemed || first.AccessCode.CurrentUses != 1 {
		t.Fatalf("first redemption = %+v %v", first, err)
	}
	replay, err := repo.RedeemAccessCode(ctx, student, nil, code.Code)
	if err != nil || !replay.AlreadyRedeemed || replay.AccessCode.CurrentUses != 1 || replay.Entitlement.ID != first.Entitlement.ID {
		t.Fatalf("same-user replay = %+v %v", replay, err)
	}
	var uses, entitlements, redemptions int
	if err := db.QueryRow(ctx, `SELECT current_uses FROM commerce_access_codes WHERE id=$1::uuid`, code.ID).Scan(&uses); err != nil || uses != 1 {
		t.Fatalf("replay changed current_uses: %d %v", uses, err)
	}
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_entitlements WHERE product_id=$1::uuid AND user_id=$2::uuid`, product.ID, student).Scan(&entitlements); err != nil || entitlements != 1 {
		t.Fatalf("replay changed entitlements: %d %v", entitlements, err)
	}
	if err := db.QueryRow(ctx, `SELECT count(*) FROM commerce_access_code_redemptions WHERE access_code_id=$1::uuid AND user_id=$2::uuid`, code.ID, student).Scan(&redemptions); err != nil || redemptions != 1 {
		t.Fatalf("replay changed redemptions: %d %v", redemptions, err)
	}
	if _, err := repo.RedeemAccessCode(ctx, other, nil, code.Code); !errors.Is(err, commerce.ErrConflict) {
		t.Fatalf("other user on exhausted code = %v, want ErrConflict", err)
	}
	if _, err := db.Exec(ctx, `UPDATE commerce_access_codes SET status='paused' WHERE id=$1::uuid`, code.ID); err != nil {
		t.Fatal(err)
	}
	if replay, err := repo.RedeemAccessCode(ctx, student, nil, code.Code); err != nil || !replay.AlreadyRedeemed {
		t.Fatalf("same-user replay after pause = %+v %v", replay, err)
	}
	if _, err := db.Exec(ctx, `UPDATE commerce_entitlements SET status='revoked',revoked_at=now() WHERE id=$1::uuid`, first.Entitlement.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.RedeemAccessCode(ctx, student, nil, code.Code); !errors.Is(err, commerce.ErrConflict) {
		t.Fatalf("replay with revoked entitlement = %v, want ErrConflict", err)
	}
}
