package postgres

import (
	"context"
	"encoding/json"
	"net"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

type entitlementDirectoryTrace struct {
	mu    sync.Mutex
	query string
	args  []any
}

func (tr *entitlementDirectoryTrace) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	tr.mu.Lock()
	defer tr.mu.Unlock()
	if strings.HasPrefix(d.SQL, entitlementSelect) {
		tr.query = d.SQL
		tr.args = append([]any(nil), d.Args...)
	}
	return ctx
}
func (*entitlementDirectoryTrace) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func TestScopedEntitlementDirectoryPostgres(t *testing.T) {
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
	tr := &entitlementDirectoryTrace{}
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
	exec(`CREATE TEMP TABLE commerce_entitlements(id uuid PRIMARY KEY DEFAULT uuidv7(), subject_type text NOT NULL,user_id uuid,school_id uuid,product_id uuid NOT NULL DEFAULT '00000000-0000-7000-8000-000000000001',source_type text NOT NULL DEFAULT 'admin_manual',source_id text NOT NULL DEFAULT '',status text NOT NULL,granted_by_user_id uuid,starts_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz,revoked_at timestamptz,revoke_reason text NOT NULL DEFAULT '',idempotency_key text NOT NULL DEFAULT '',revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),CHECK((subject_type='user' AND user_id IS NOT NULL AND school_id IS NULL) OR (subject_type='school' AND school_id IS NOT NULL AND user_id IS NULL)))`)
	exec(`CREATE INDEX commerce_entitlements_user_active_idx ON commerce_entitlements(user_id,status,starts_at,expires_at,product_id) WHERE user_id IS NOT NULL`)
	exec(`CREATE INDEX commerce_entitlements_school_active_idx ON commerce_entitlements(school_id,status,starts_at,expires_at,product_id) WHERE school_id IS NOT NULL`)
	exec(`INSERT INTO commerce_entitlements(subject_type,user_id,school_id,status,created_at)
 SELECT kind,CASE WHEN kind='user' THEN key END,CASE WHEN kind='school' THEN key END,CASE WHEN n%2=0 THEN 'active' ELSE 'expired' END,now()-make_interval(secs=>n)
 FROM (SELECT ('a0000000-0000-7000-8000-'||lpad(s::text,12,'0'))::uuid key,n FROM generate_series(1,600) s CROSS JOIN generate_series(1,50) n) x CROSS JOIN (VALUES('user'),('school')) kinds(kind)`)
	exec("ANALYZE commerce_entitlements")
	repo := New(db, nil)
	const subject = "a0000000-0000-7000-8000-000000000123"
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
	const old = entitlementSelect + " WHERE ($1='' OR subject_type=$1) AND ($2='' OR user_id::text=$2 OR school_id::text=$2) ORDER BY created_at DESC,id DESC LIMIT $3 OFFSET $4"
	for _, kind := range []commerce.SubjectType{commerce.SubjectSchool, commerce.SubjectUser} {
		t.Run(string(kind), func(t *testing.T) {
			first, err := repo.ListEntitlements(ctx, 1, 25, kind, subject)
			if err != nil || len(first.Items) != 25 || !first.HasMore {
				t.Fatalf("page1: %d %v %v", len(first.Items), first.HasMore, err)
			}
			second, err := repo.ListEntitlements(ctx, 2, 25, kind, subject)
			if err != nil || len(second.Items) != 25 || second.HasMore {
				t.Fatalf("page2: %d %v %v", len(second.Items), second.HasMore, err)
			}
			seen := map[string]bool{}
			for _, item := range append(first.Items, second.Items...) {
				id := item.UserID
				if kind == commerce.SubjectSchool {
					id = item.SchoolID
				}
				if item.SubjectType != kind || id != subject || seen[item.ID] {
					t.Fatal("scope/paging mismatch")
				}
				seen[item.ID] = true
			}
			if !first.Items[24].CreatedAt.After(second.Items[0].CreatedAt) {
				t.Fatal("unstable page order")
			}
			tr.mu.Lock()
			q, args := tr.query, append([]any(nil), tr.args...)
			tr.mu.Unlock()
			before := explain(old, string(kind), subject, 26, 25)
			after := explain(q, args...)
			raw, _ := json.Marshal(after.Plan)
			index := "commerce_entitlements_" + string(kind) + "_active_idx"
			t.Logf("60,000 synthetic grants; %s scope 50 rows; local execution %.3f -> %.3f ms, not SLA", kind, before.ExecutionTime, after.ExecutionTime)
			if !strings.Contains(string(raw), index) {
				t.Fatalf("typed directory does not use existing %s: %s", index, raw)
			}
		})
	}
	for _, invalid := range []string{"not-a-uuid", "a0000000000070008000000000000123", "A0000000-0000-7000-8000-000000000123"} {
		page, err := repo.ListEntitlements(ctx, 1, 10, commerce.SubjectSchool, invalid)
		if err != nil || len(page.Items) != 0 || page.HasMore || page.Page != 1 || page.Limit != 10 {
			t.Fatalf("invalid ID compatibility: %+v %v", page, err)
		}
	}
	both, err := repo.ListEntitlements(ctx, 1, 50, "", subject)
	if err != nil || len(both.Items) != 50 || !both.HasMore {
		t.Fatalf("untyped query changed: %d %v %v", len(both.Items), both.HasMore, err)
	}
	if !t.Failed() {
		t.Log("ACTUAL_SCOPED_ENTITLEMENT_DIRECTORY_INDEX")
	}
}
