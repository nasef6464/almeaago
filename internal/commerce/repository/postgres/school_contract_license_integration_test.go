package postgres_test

import (
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
	commercerepo "github.com/nasef6464/almeaago/internal/commerce/repository/postgres"
	orgrepo "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	"net"
	"os"
	"testing"
	"time"
)

type testLicenseCatalog struct{}

func (testLicenseCatalog) CourseCommerceScope(_ context.Context, id string) (string, string, bool, error) {
	if id == "a4000000-0000-4000-8000-000000000021" {
		return "a4000000-0000-4000-8000-000000000005", "a4000000-0000-4000-8000-000000000099", true, nil
	}
	return "a4000000-0000-4000-8000-000000000006", "a4000000-0000-4000-8000-000000000099", true, nil
}

func TestSchoolSponsoredPathLicensePreservesIndependentAccessPostgres(t *testing.T) {
	dsn := os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable local PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() {
		t.Fatal("requires loopback disposable DB")
	}
	cfg.MaxConns = 1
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
	exec(`
 CREATE TEMP TABLE schools(id uuid,status text);
 CREATE TEMP TABLE school_memberships(school_id uuid,user_id uuid,status text);
 CREATE TEMP TABLE school_contracts(id uuid,school_id uuid,status text,valid_from timestamptz,valid_until timestamptz,metadata jsonb);
 CREATE TEMP TABLE school_contract_modules(contract_id uuid,module_code text,enabled bool);
 CREATE TEMP TABLE paths(id uuid,code text,parent_path_id uuid,status text);
 CREATE TEMP TABLE commerce_products(id uuid,product_type text,course_id uuid,status text,is_visible bool,access_mode text);
 CREATE TEMP TABLE commerce_packages(id uuid,product_id uuid,seat_capacity int);
 CREATE TEMP TABLE commerce_package_items(package_id uuid,scope_type text,course_id uuid,path_id uuid,subject_id uuid,content_type text);
 CREATE TEMP TABLE commerce_entitlements(id uuid,subject_type text,user_id uuid,school_id uuid,product_id uuid,source_type text,status text,starts_at timestamptz,expires_at timestamptz,created_at timestamptz);
 CREATE TEMP TABLE commerce_access_codes(id uuid,school_id uuid);
 CREATE TEMP TABLE commerce_access_code_redemptions(access_code_id uuid,entitlement_id uuid);
 CREATE TEMP TABLE commerce_school_seat_assignments(school_entitlement_id uuid,user_entitlement_id uuid,status text);
 INSERT INTO schools VALUES ('a4000000-0000-4000-8000-000000000001','active');
 INSERT INTO school_memberships VALUES ('a4000000-0000-4000-8000-000000000001','a4000000-0000-4000-8000-000000000002','active');
 INSERT INTO school_contracts VALUES ('a4000000-0000-4000-8000-000000000003','a4000000-0000-4000-8000-000000000001','active',NULL,NULL,'{"allowedPaths":["qudurat_general"]}');
 INSERT INTO school_contract_modules VALUES ('a4000000-0000-4000-8000-000000000003','PATHS_AND_COURSES',true);
 INSERT INTO paths VALUES ('a4000000-0000-4000-8000-000000000004','qudrat',NULL,'active'),('a4000000-0000-4000-8000-000000000005','quant','a4000000-0000-4000-8000-000000000004','active'),('a4000000-0000-4000-8000-000000000006','ENGLISH',NULL,'active');
 INSERT INTO commerce_products VALUES ('a4000000-0000-4000-8000-000000000007','package',NULL,'active',true,'paid'),('a4000000-0000-4000-8000-000000000031','course','a4000000-0000-4000-8000-000000000021','active',true,'paid'),('a4000000-0000-4000-8000-000000000032','course','a4000000-0000-4000-8000-000000000022','active',true,'paid');
 INSERT INTO commerce_packages VALUES ('a4000000-0000-4000-8000-000000000008','a4000000-0000-4000-8000-000000000007',NULL);
 INSERT INTO commerce_package_items VALUES ('a4000000-0000-4000-8000-000000000008','all',NULL,NULL,NULL,NULL);
 INSERT INTO commerce_entitlements VALUES ('a4000000-0000-4000-8000-000000000009','school',NULL,'a4000000-0000-4000-8000-000000000001','a4000000-0000-4000-8000-000000000007','manual','active',now(),NULL,now());
 `)
	const user = "a4000000-0000-4000-8000-000000000002"
	const child = "a4000000-0000-4000-8000-000000000005"
	const outside = "a4000000-0000-4000-8000-000000000006"
	const subject = "a4000000-0000-4000-8000-000000000099"
	svc := commerceapp.NewService(commercerepo.New(db, nil), testLicenseCatalog{}, nil, orgrepo.New(db, nil))
	check := func(name, path string, want bool) {
		t.Helper()
		got, err := svc.CheckFoundationAccess(ctx, user, path, subject)
		if err != nil || got.Allowed != want {
			t.Errorf("%s allowed=%v want=%v err=%v", name, got.Allowed, want, err)
		}
	}
	checkCourse := func(id string, want bool) {
		t.Helper()
		allowed, configured, _, err := svc.CheckCourseAccess(ctx, user, id)
		if err != nil || !configured || allowed != want {
			t.Errorf("paid course %s allowed=%v configured=%v want=%v err=%v", id, allowed, configured, want, err)
		}
	}
	const courseChild = "a4000000-0000-4000-8000-000000000021"
	const courseOutside = "a4000000-0000-4000-8000-000000000022"
	checkCourse(courseChild, true)
	checkCourse(courseOutside, false)

	check("parent alias grants child", child, true)
	check("unlicensed English excluded", outside, false)
	// School-bound user entitlements must not bypass school contract policy.
	exec(`INSERT INTO commerce_entitlements VALUES ('a4000000-0000-4000-8000-000000000010','user','a4000000-0000-4000-8000-000000000002',NULL,'a4000000-0000-4000-8000-000000000007','access_code','active',now(),NULL,now());
 INSERT INTO commerce_access_codes VALUES ('a4000000-0000-4000-8000-000000000011','a4000000-0000-4000-8000-000000000001');
 INSERT INTO commerce_access_code_redemptions VALUES ('a4000000-0000-4000-8000-000000000011','a4000000-0000-4000-8000-000000000010');
 INSERT INTO commerce_entitlements VALUES ('a4000000-0000-4000-8000-000000000012','user','a4000000-0000-4000-8000-000000000002',NULL,'a4000000-0000-4000-8000-000000000007','school_contract','active',now(),NULL,now());
 INSERT INTO commerce_school_seat_assignments VALUES ('a4000000-0000-4000-8000-000000000009','a4000000-0000-4000-8000-000000000012','active')`)
	check("school-bound code and seat valid in licensed path", child, true)
	check("school-bound code and seat do not unlock English", outside, false)
	checkCourse(courseOutside, false)
	checkCourse(courseChild, true)
	exec(`UPDATE school_contract_modules SET enabled=false`)
	check("disabled paths module closes school-sponsored access", child, false)
	exec(`UPDATE school_contract_modules SET enabled=true; UPDATE school_memberships SET status='revoked'`)
	check("revoked membership closes school-sponsored access", child, false)
	exec(`INSERT INTO commerce_entitlements VALUES ('a4000000-0000-4000-8000-000000000013','user','a4000000-0000-4000-8000-000000000002',NULL,'a4000000-0000-4000-8000-000000000007','individual_purchase','active',now(),NULL,now())`)
	check("independent purchase still unlocks", outside, true)
	checkCourse(courseOutside, true)
}
