package postgres

import (
	"context"
	"net"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

func TestSchoolPortfolioPostgres(t *testing.T) {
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
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(q string) {
		t.Helper()
		if _, err := db.Exec(ctx, q); err != nil {
			t.Fatal(err)
		}
	}
	exec(`CREATE TEMP TABLE schools(id uuid PRIMARY KEY,code text NOT NULL,name text NOT NULL,status text NOT NULL,metadata jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now())`)
	exec(`CREATE TEMP TABLE classes(school_id uuid,status text)`)
	exec(`CREATE TEMP TABLE school_memberships(school_id uuid,role text,status text)`)
	exec(`CREATE TEMP TABLE school_supervisor_scopes(school_id uuid,supervisor_user_id uuid,status text)`)
	exec(`CREATE TEMP TABLE commerce_entitlements(school_id uuid,subject_type text,status text,starts_at timestamptz,expires_at timestamptz)`)
	exec(`CREATE TEMP TABLE commerce_access_codes(school_id uuid,status text,starts_at timestamptz,expires_at timestamptz,current_uses integer,max_uses integer)`)
	exec(`CREATE TEMP TABLE school_contracts(school_id uuid UNIQUE,status text,valid_from timestamptz,valid_until timestamptz)`)
	exec(`INSERT INTO schools(id,code,name,status)
 SELECT ('10000000-0000-7000-8000-'||lpad(n::text,12,'0'))::uuid,'SCH-'||n,
 CASE WHEN n=123 THEN 'مدرسة النسبة %_' ELSE 'مدرسة '||n END,
 CASE WHEN n=124 THEN 'archived' WHEN n=125 THEN 'suspended' ELSE 'active' END
 FROM generate_series(1,125)n`)
	exec(`INSERT INTO classes SELECT id,'active' FROM schools WHERE code IN ('SCH-1','SCH-2','SCH-3','SCH-4','SCH-5','SCH-124')`)
	exec(`INSERT INTO school_memberships SELECT id,'student','active' FROM schools WHERE code IN ('SCH-1','SCH-2','SCH-3','SCH-5','SCH-124')`)
	exec(`INSERT INTO school_memberships SELECT id,'teacher','active' FROM schools WHERE code IN ('SCH-1','SCH-4','SCH-5')`)
	exec(`INSERT INTO school_memberships SELECT id,'student','inactive' FROM schools WHERE code='SCH-6'`)
	exec(`INSERT INTO school_contracts SELECT id,'active',
 CASE WHEN code='SCH-3' THEN now()+interval '1 day' END,
 CASE WHEN code='SCH-2' THEN now()-interval '1 day' END
 FROM schools WHERE code IN ('SCH-1','SCH-2','SCH-3','SCH-5')`)
	exec(`INSERT INTO commerce_entitlements SELECT id,'school','active',now()-interval '1 day',NULL FROM schools WHERE code='SCH-3'`)
	exec(`INSERT INTO commerce_entitlements SELECT id,'school','active',now()+interval '1 day',NULL FROM schools WHERE code='SCH-2'`)
	exec(`INSERT INTO commerce_access_codes SELECT id,'active',now()-interval '1 day',now()+interval '1 day',0,1 FROM schools WHERE code IN ('SCH-4','SCH-5')`)
	exec(`INSERT INTO commerce_access_codes SELECT id,'active',now()+interval '1 day',now()+interval '2 day',0,1 FROM schools WHERE code='SCH-2'`)
	exec(`INSERT INTO commerce_access_codes SELECT id,'active',now()-interval '1 day',now()+interval '1 day',1,1 FROM schools WHERE code='SCH-2'`)
	repo := New(db, nil)
	summary, err := repo.SchoolPortfolioSummary(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if summary.TotalSchools != 123 || summary.Ready != 2 || summary.NearReady != 3 || summary.NeedsSetup != 118 || summary.TotalStudents != 4 || summary.TotalClasses != 5 || summary.AsOf.IsZero() {
		t.Fatalf("bad summary %+v", summary)
	}
	seen := map[string]bool{}
	rows := map[string]org.SchoolPortfolioRow{}
	for p := 1; p <= 5; p++ {
		page, err := repo.SchoolPortfolio(ctx, org.SchoolPortfolioQuery{Page: p, Limit: 25, Readiness: "all"})
		if err != nil {
			t.Fatal(err)
		}
		want := 25
		if p == 5 {
			want = 23
		}
		if len(page.Schools) != want || page.HasMore != (p < 5) || page.Page != p || page.Limit != 25 {
			t.Fatalf("bad page %d: %d %v", p, len(page.Schools), page.HasMore)
		}
		for _, row := range page.Schools {
			if seen[row.School.ID] || row.School.Status != "active" {
				t.Fatal("scope or duplicate")
			}
			seen[row.School.ID] = true
			rows[row.School.Code] = row
		}
	}
	if len(seen) != 123 || rows["SCH-1"].ReadinessScore != 80 || !rows["SCH-1"].ContractEffective || rows["SCH-2"].ReadinessScore != 40 || rows["SCH-2"].ContractEffective || rows["SCH-2"].School.Stats.ContractStatus != "active" || rows["SCH-3"].ReadinessScore != 60 || rows["SCH-3"].ContractEffective || rows["SCH-4"].ReadinessScore != 60 || rows["SCH-5"].ReadinessScore != 100 {
		t.Fatalf("score/raw contract/entitlement mismatch: %+v %+v %+v %+v %+v", rows["SCH-1"], rows["SCH-2"], rows["SCH-3"], rows["SCH-4"], rows["SCH-5"])
	}
	ready, err := repo.SchoolPortfolio(ctx, org.SchoolPortfolioQuery{Page: 1, Limit: 25, Readiness: "ready"})
	if err != nil || len(ready.Schools) != 2 || ready.HasMore {
		t.Fatalf("ready filter before pagination: %+v %v", ready, err)
	}
	for _, q := range []string{"sch-123", "النسبة", "%", "_"} {
		page, err := repo.SchoolPortfolio(ctx, org.SchoolPortfolioQuery{Page: 1, Limit: 25, Readiness: "all", Search: q})
		if err != nil || len(page.Schools) != 1 || page.Schools[0].School.Code != "SCH-123" {
			t.Fatalf("literal code/name search %q: %+v %v", q, page, err)
		}
	}
	page, err := repo.SchoolPortfolio(ctx, org.SchoolPortfolioQuery{Page: 1, Limit: 25, Readiness: "all", Search: "ch-12"})
	if err != nil || len(page.Schools) != 5 {
		t.Fatalf("partial code search: %d %v", len(page.Schools), err)
	}
	for _, item := range page.Schools {
		if !strings.Contains(strings.ToLower(item.School.Code), "ch-12") {
			t.Fatal("code search drift")
		}
	}
	// Existing scoped endpoint preserves raw contract status and exact facts.
	legacy, err := repo.ListSchools(ctx, org.AccessContext{ActorRoles: []identity.Role{identity.RoleAdmin}}, org.SchoolListQuery{Page: 1, Limit: 25, Search: "SCH-2"})
	if err != nil || len(legacy.Schools) != 1 || legacy.Schools[0].Stats != rows["SCH-2"].School.Stats {
		t.Fatalf("legacy facts mismatch: %+v %v", legacy, err)
	}
	detail, err := repo.SchoolByID(ctx, org.AccessContext{}, rows["SCH-2"].School.ID)
	if err != nil || detail.Stats != rows["SCH-2"].School.Stats || !detail.Stats.FactsKnown || detail.Stats.ContractEffective || !rows["SCH-1"].School.Stats.ContractEffective {
		t.Fatalf("detail stats mismatch: %+v %v", detail, err)
	}
	exec("UPDATE schools SET status='archived' WHERE code='SCH-5'")
	after, err := repo.SchoolPortfolioSummary(ctx)
	if err != nil || after.TotalSchools != 122 || after.Ready != 1 {
		t.Fatalf("archive: %+v %v", after, err)
	}
	t.Log("ACTUAL_ADMIN_SCHOOL_PORTFOLIO_SCOPE_SUMMARY")
}
