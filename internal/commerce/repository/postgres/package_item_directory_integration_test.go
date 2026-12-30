package postgres

import (
	"context"
	"encoding/json"
	"net"
	"os"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

type packageItemDirectoryTrace struct {
	mu    sync.Mutex
	query string
	args  []any
}

func (tr *packageItemDirectoryTrace) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	tr.mu.Lock()
	defer tr.mu.Unlock()
	if strings.Contains(d.SQL, "FROM commerce_package_items WHERE package_id") && strings.Contains(d.SQL, "ANY(") {
		tr.query = d.SQL
		tr.args = append([]any(nil), d.Args...)
	}
	return ctx
}
func (*packageItemDirectoryTrace) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func TestPackageItemDirectoryPostgres(t *testing.T) {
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
	tr := &packageItemDirectoryTrace{}
	cfg.ConnConfig.Tracer = tr
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(sql string) {
		t.Helper()
		if _, err := db.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	exec(`CREATE TEMP TABLE commerce_products(id uuid PRIMARY KEY,code text NOT NULL,product_type text NOT NULL,name text NOT NULL,description text DEFAULT '',status text DEFAULT 'active',access_mode text DEFAULT 'paid',price_minor bigint DEFAULT 100,currency text DEFAULT 'SAR',course_id uuid,is_visible boolean DEFAULT true,revision integer DEFAULT 1,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now())`)
	exec(`CREATE TEMP TABLE commerce_packages(id uuid PRIMARY KEY,product_id uuid NOT NULL UNIQUE,package_kind text NOT NULL,seat_capacity integer,validity_days integer)`)
	exec(`CREATE TEMP TABLE commerce_package_items(package_id uuid NOT NULL,scope_type text NOT NULL,course_id uuid,path_id uuid,subject_id uuid,content_type text)`)
	exec(`CREATE UNIQUE INDEX commerce_package_items_unique_idx ON commerce_package_items(package_id,scope_type,COALESCE(course_id,'00000000-0000-0000-0000-000000000000'::uuid),COALESCE(path_id,'00000000-0000-0000-0000-000000000000'::uuid),COALESCE(subject_id,'00000000-0000-0000-0000-000000000000'::uuid),COALESCE(content_type,''))`)
	exec(`INSERT INTO commerce_products(id,code,product_type,name)
	SELECT ('10000000-0000-7000-8000-'||lpad(n::text,12,'0'))::uuid,'product-'||n,CASE WHEN n<=2 THEN 'membership' ELSE 'package' END,CASE WHEN n<=2 THEN 'chosen '||n ELSE 'other '||n END FROM generate_series(1,20000)n`)
	exec(`INSERT INTO commerce_packages(id,product_id,package_kind)
	SELECT ('20000000-0000-7000-8000-'||lpad(n::text,12,'0'))::uuid,('10000000-0000-7000-8000-'||lpad(n::text,12,'0'))::uuid,CASE WHEN n<=2 THEN 'membership' ELSE 'bundle' END FROM generate_series(1,20000)n`)
	exec(`INSERT INTO commerce_package_items(package_id,scope_type,content_type)
	SELECT id,'content_type',kind FROM commerce_packages CROSS JOIN (VALUES('courses'),('tests'),('foundation')) kinds(kind)`)
	exec("UPDATE commerce_package_items SET content_type='mock_exams' WHERE package_id='20000000-0000-7000-8000-000000000002' AND content_type='tests'")
	exec("ANALYZE commerce_package_items")
	repo := New(db, nil)
	type explainDoc struct {
		Plan          map[string]any
		ExecutionTime float64 `json:"Execution Time"`
	}
	explain := func(q string, args ...any) explainDoc {
		t.Helper()
		var raw []byte
		if err := db.QueryRow(ctx, "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) "+q, args...).Scan(&raw); err != nil {
			t.Fatal(err)
		}
		var docs []explainDoc
		if err := json.Unmarshal(raw, &docs); err != nil || len(docs) != 1 {
			t.Fatalf("invalid plan: %v", err)
		}
		return docs[0]
	}
	const old = "SELECT package_id::text,scope_type,COALESCE(course_id::text,''),COALESCE(path_id::text,''),COALESCE(subject_id::text,''),COALESCE(content_type,'') FROM commerce_package_items WHERE package_id::text=ANY($1::text[]) ORDER BY package_id,scope_type,course_id,path_id,subject_id,content_type"
	packages := []string{"20000000-0000-7000-8000-000000000001", "20000000-0000-7000-8000-000000000002"}
	before := explain(old, packages)
	verify := func(t *testing.T, products []commerce.Product) {
		t.Helper()
		if len(products) != 2 {
			t.Fatalf("got %d products", len(products))
		}
		for _, p := range products {
			if p.Package == nil || len(p.Package.Items) != 3 || !strings.HasPrefix(p.Name, "chosen") {
				t.Fatalf("incorrect package assembly: %+v", p)
			}
			last := commerce.ContentType("tests")
			if p.Name == "chosen 2" {
				last = "mock_exams"
			}
			want := []commerce.PackageItem{{ScopeType: "content_type", ContentType: "courses"}, {ScopeType: "content_type", ContentType: "foundation"}, {ScopeType: "content_type", ContentType: last}}
			if !reflect.DeepEqual(p.Package.Items, want) {
				t.Fatalf("items not in order: %+v", p.Package.Items)
			}
		}
		tr.mu.Lock()
		q, args := tr.query, append([]any(nil), tr.args...)
		tr.mu.Unlock()
		if q == "" {
			t.Fatal("missing exact item query")
		}
		after := explain(q, args...)
		raw, _ := json.Marshal(after.Plan)
		t.Logf("60,000 synthetic items; 6 selected; local execution %.3f -> %.3f ms (not SLA)", before.ExecutionTime, after.ExecutionTime)
		if !strings.Contains(string(raw), "commerce_package_items_unique_idx") {
			t.Fatalf("package ID query does not use existing index: %s", raw)
		}
	}
	clearTrace := func() {
		tr.mu.Lock()
		tr.query, tr.args = "", nil
		tr.mu.Unlock()
	}
	t.Run("admin directory", func(t *testing.T) {
		clearTrace()
		page, err := repo.ListProducts(ctx, 1, 25, "", "", "chosen")
		if err != nil || page.HasMore {
			t.Fatalf("page: %v", err)
		}
		verify(t, page.Items)
	})
	t.Run("public memberships", func(t *testing.T) {
		clearTrace()
		products, err := repo.ListPublicMemberships(ctx)
		if err != nil {
			t.Fatal(err)
		}
		verify(t, products)
	})
	t.Run("existing batch resolver", func(t *testing.T) {
		clearTrace()
		out, err := repo.GetProductsByIDs(ctx, []string{"10000000-0000-7000-8000-000000000001", "10000000-0000-7000-8000-000000000002"})
		if err != nil {
			t.Fatal(err)
		}
		products := make([]commerce.Product, 0, 2)
		for _, p := range out {
			products = append(products, p)
		}
		verify(t, products)
	})
	if !t.Failed() {
		t.Log("ACTUAL_PACKAGE_ITEM_DIRECTORY_INDEX")
	}
}
