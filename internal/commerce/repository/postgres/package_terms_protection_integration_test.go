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

func TestPackageTermsProtectExistingSubscriptionsPostgres(t *testing.T) {
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL") == "" {
		t.Skip("requires migrated disposable loopback PostgreSQL")
	}
	cfg, err := pgxpool.ParseConfig(os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "localhost" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("loopback PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	suffix := fmt.Sprint(time.Now().UnixNano())
	insert := func(query string, args ...any) string {
		t.Helper()
		var id string
		if e := db.QueryRow(ctx, query, args...).Scan(&id); e != nil {
			t.Fatal(e)
		}
		return id
	}
	admin := insert(`INSERT INTO users(email,name,password_hash) VALUES($1,'synthetic admin','not-login') RETURNING id::text`, "package-admin-"+suffix+"@example.invalid")
	student := insert(`INSERT INTO users(email,name,password_hash) VALUES($1,'synthetic student','not-login') RETURNING id::text`, "package-student-"+suffix+"@example.invalid")
	path := insert(`INSERT INTO paths(code,name) VALUES($1,'synthetic path') RETURNING id::text`, "P"+suffix)
	subject := insert(`INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'S','synthetic material') RETURNING id::text`, path)
	repo := New(db, isolatedAuditStub{})
	testScope := commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: subject, ContentType: commerce.ContentTests}
	bankScope := commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: subject, ContentType: commerce.ContentBanks}
	write := commerce.ProductWrite{Code: "PACKTERMS" + suffix, ProductType: commerce.ProductPackage, Name: "Synthetic package", Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 1000, Currency: "SAR", IsVisible: true, Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{bankScope}}}
	product, err := repo.CreateProduct(ctx, admin, write)
	if err != nil {
		t.Fatal(err)
	}
	// An unsold draft/offer may be changed.
	write.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{testScope}}
	product, err = repo.UpdateProduct(ctx, admin, product.ID, product.Revision, write)
	if err != nil {
		t.Fatalf("unsold revision: %v", err)
	}
	order, err := repo.CreatePaymentRequest(ctx, student, commerce.CheckoutCreate{ProductID: product.ID, PaymentMethod: commerce.PaymentTransfer, IdempotencyKey: "package-terms-order-" + suffix}, commerce.CheckoutPolicy{GatewayMode: commerce.GatewayManualReview, ProviderCode: "manual"}, commerce.RevenuePolicySnapshot{})
	if err != nil {
		t.Fatal(err)
	}
	reject := func(w commerce.ProductWrite, label string) {
		t.Helper()
		_, e := repo.UpdateProduct(ctx, admin, product.ID, product.Revision, w)
		if !errors.Is(e, commerce.ErrConflict) {
			t.Fatalf("%s should reject, got %v", label, e)
		}
	}
	narrowed := write
	narrowed.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{bankScope}}
	reject(narrowed, "pending checkout lost tests")
	paid, err := repo.ReviewPaymentRequest(ctx, admin, order.ID, commerce.PaymentReview{ExpectedRevision: order.Revision, Status: commerce.PaymentPaid, ApprovalEvidence: "isolated verification"})
	if err != nil || paid.Status != commerce.PaymentPaid {
		t.Fatalf("settlement: %+v %v", paid, err)
	}
	reject(narrowed, "active subscriber lost tests")
	archived := write
	archived.Status = commerce.ProductArchived
	reject(archived, "active subscriber archived product")
	days := 7
	shorter := write
	shorter.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, ValidityDays: &days, Items: []commerce.PackageItem{testScope}}
	reject(shorter, "active subscriber altered package terms")
	// Extra coverage is deliberate and safe; hide sale and change future price without revoking old access.
	write.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{testScope, bankScope}}
	write.IsVisible = false
	write.PriceMinor = 2000
	product, err = repo.UpdateProduct(ctx, admin, product.ID, product.Revision, write)
	if err != nil {
		t.Fatalf("safe additive/offer edit: %v", err)
	}
	for _, kind := range []commerce.ContentType{commerce.ContentTests, commerce.ContentBanks} {
		d, e := repo.ResolveScopedAccess(ctx, student, nil, path, subject, "", kind, true)
		if e != nil || !d.Allowed {
			t.Fatalf("old learner lost %s: %+v %v", kind, d, e)
		}
	}
	if product.IsVisible || product.PriceMinor != 2000 {
		t.Fatalf("offer edit not persisted: %+v", product)
	}
	// Replacing two selected sections with every section of the SAME material
	// broadens access instead of removing it.
	write.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeSubject, SubjectID: subject}}}
	product, err = repo.UpdateProduct(ctx, admin, product.ID, product.Revision, write)
	if err != nil {
		t.Fatalf("whole material should preserve existing sections: %v", err)
	}
	for _, kind := range []commerce.ContentType{commerce.ContentTests, commerce.ContentBanks, commerce.ContentFoundation} {
		d, e := repo.ResolveScopedAccess(ctx, student, nil, path, subject, "", kind, true)
		if e != nil || !d.Allowed {
			t.Fatalf("broadened learner missing %s: %+v %v", kind, d, e)
		}
	}
	// A copy must name the exact source revision; its new offer never overwrites source.
	stale := product.Revision - 1
	copyWrite := write
	copyWrite.Code = "COPYTERMS" + suffix
	copyWrite.CopiedFromProductID = product.ID
	copyWrite.CopiedFromProductRevision = &stale
	copyWrite.IsVisible = false
	if _, e := repo.CreateProduct(ctx, admin, copyWrite); !errors.Is(e, commerce.ErrVersionConflict) {
		t.Fatalf("stale copy revision accepted: %v", e)
	}
	copyWrite.CopiedFromProductRevision = &product.Revision
	copied, e := repo.CreateProduct(ctx, admin, copyWrite)
	if e != nil || copied.ID == product.ID || copied.IsVisible {
		t.Fatalf("independent hidden copy: %+v %v", copied, e)
	}
	if _, e = repo.UpdateProduct(ctx, admin, copied.ID, copied.Revision, copyWrite); !errors.Is(e, commerce.ErrConflict) {
		t.Fatalf("copy provenance is not an edit field: %v", e)
	}
	// Outstanding activation code retains its purchased scope even when the
	// product is not yet sold to any student.
	write.Code = "CODETERMS" + suffix
	write.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{testScope}}
	write.IsVisible = true
	codeProduct, e := repo.CreateProduct(ctx, admin, write)
	if e != nil {
		t.Fatal(e)
	}
	start := time.Now().UTC().Add(-time.Minute)
	code, e := repo.CreateAccessCode(ctx, admin, commerce.AccessCodeCreate{Code: "SAFE" + suffix, ProductID: codeProduct.ID, MaxUses: 2, StartsAt: &start, ExpiresAt: start.Add(time.Hour)})
	if e != nil {
		t.Fatal(e)
	}
	badCode := write
	badCode.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{bankScope}}
	if _, e = repo.UpdateProduct(ctx, admin, codeProduct.ID, codeProduct.Revision, badCode); !errors.Is(e, commerce.ErrConflict) {
		t.Fatalf("issued code terms should reject: %v", e)
	}
	code, e = repo.UpdateAccessCodeStatus(ctx, admin, code.ID, code.Revision, commerce.AccessCodeArchived)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = repo.UpdateProduct(ctx, admin, codeProduct.ID, codeProduct.Revision, badCode); !errors.Is(e, commerce.ErrConflict) {
		t.Fatalf("reactivatable archived code terms should reject: %v", e)
	}
	code, e = repo.UpdateAccessCodeStatus(ctx, admin, code.ID, code.Revision, commerce.AccessCodeActive)
	if e != nil {
		t.Fatal(e)
	}
	write.IsVisible = false
	codeProduct, e = repo.UpdateProduct(ctx, admin, codeProduct.ID, codeProduct.Revision, write)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = repo.RedeemAccessCode(ctx, student, nil, code.Code); e != nil {
		t.Fatalf("code should redeem when sale hidden: %v", e)
	}
	// A grant that is being committed must not race a scope edit and leave
	// the newly assigned student with a different package.
	write.Code = "RACETERMS" + suffix
	write.IsVisible = true
	raceProduct, e := repo.CreateProduct(ctx, admin, write)
	if e != nil {
		t.Fatal(e)
	}
	grantTx, e := db.Begin(ctx)
	if e != nil {
		t.Fatal(e)
	}
	defer grantTx.Rollback(ctx)
	if _, e = grantTx.Exec(ctx, `SELECT id FROM commerce_products WHERE id=$1::uuid FOR SHARE`, raceProduct.ID); e != nil {
		t.Fatal(e)
	}
	if _, e = grantTx.Exec(ctx, `INSERT INTO commerce_entitlements(subject_type,user_id,product_id,source_type,source_id,status,starts_at,idempotency_key) VALUES('user',$1::uuid,$2::uuid,'admin_manual',$3,'active',now()+interval '1 day',$3)`, student, raceProduct.ID, "race-grant-"+suffix); e != nil {
		t.Fatal(e)
	}
	badRace := write
	badRace.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{bankScope}}
	finished := make(chan error, 1)
	go func() {
		_, updateErr := repo.UpdateProduct(ctx, admin, raceProduct.ID, raceProduct.Revision, badRace)
		finished <- updateErr
	}()
	select {
	case updateErr := <-finished:
		t.Fatalf("edit escaped uncommitted grant lock: %v", updateErr)
	case <-time.After(100 * time.Millisecond):
	}
	if e = grantTx.Commit(ctx); e != nil {
		t.Fatal(e)
	}
	select {
	case updateErr := <-finished:
		if !errors.Is(updateErr, commerce.ErrConflict) {
			t.Fatalf("scheduled grant should protect terms: %v", updateErr)
		}
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	// A composite offer grants exactly the union of its selected rules.
	sibling := insert(`INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'SIB','synthetic sibling') RETURNING id::text`, path)
	foreignPath := insert(`INSERT INTO paths(code,name) VALUES($1,'synthetic foreign path') RETURNING id::text`, "foreign"+suffix)
	foreignSubject := insert(`INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'OTHER','synthetic foreign') RETURNING id::text`, foreignPath)
	multiStudent := insert(`INSERT INTO users(email,name,password_hash) VALUES($1,'synthetic composite learner','not-login') RETURNING id::text`, "package-composite-"+suffix+"@example.invalid")
	write.Code = "MULTITERMS" + suffix
	write.Package = &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{testScope, {ScopeType: commerce.ScopeSubject, SubjectID: sibling}, {ScopeType: commerce.ScopePath, PathID: path, ContentType: commerce.ContentMockExams}}}
	merged, e := repo.CreateProduct(ctx, admin, write)
	if e != nil {
		t.Fatal(e)
	}
	now := time.Now().UTC()
	if _, e = repo.GrantEntitlement(ctx, admin, commerce.EntitlementGrant{SubjectType: commerce.SubjectUser, UserID: multiStudent, ProductID: merged.ID, StartsAt: &now, IdempotencyKey: "composite-" + suffix}); e != nil {
		t.Fatal(e)
	}
	for _, c := range []struct {
		path, subject string
		content       commerce.ContentType
		allowed       bool
	}{
		{path, subject, commerce.ContentTests, true}, {path, subject, commerce.ContentFoundation, false},
		{path, sibling, commerce.ContentFoundation, true}, {path, sibling, commerce.ContentLibrary, true},
		{path, subject, commerce.ContentMockExams, true}, {foreignPath, foreignSubject, commerce.ContentMockExams, false},
		{foreignPath, foreignSubject, commerce.ContentTests, false},
	} {
		d, e := repo.ResolveScopedAccess(ctx, multiStudent, nil, c.path, c.subject, "", c.content, true)
		if e != nil || d.Allowed != c.allowed {
			t.Fatalf("composite scope mismatch: %+v %+v %v", c, d, e)
		}
	}
	t.Log("ACTUAL_PACKAGE_COMPOSITE_SCOPE_ACCESS")
	t.Log("ACTUAL_PACKAGE_TERMS_PROTECT_EXISTING_SUBSCRIPTIONS")
}
