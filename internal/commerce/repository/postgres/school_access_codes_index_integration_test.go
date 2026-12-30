package postgres

import (
	"context"
	"encoding/json"
	"github.com/jackc/pgx/v5/pgxpool"
	"net"
	"os"
	"strings"
	"testing"
	"time"
)

func TestSchoolAccessCodeDirectoryIndexPostgres(t *testing.T) {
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
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`CREATE TEMP TABLE commerce_access_codes(id uuid PRIMARY KEY DEFAULT uuidv7(),code text NOT NULL DEFAULT uuidv7()::text,product_id uuid NOT NULL DEFAULT '00000000-0000-7000-8000-000000000001',school_id uuid,status text,starts_at timestamptz,expires_at timestamptz,current_uses integer,max_uses integer,revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz)`)
	// 600 synthetic schools ×100 codes, and 1000 individual codes outside school scope.
	exec(`INSERT INTO commerce_access_codes(school_id,status,starts_at,expires_at,current_uses,max_uses,updated_at)
 SELECT ('00000000-0000-7000-8000-'||lpad(s::text,12,'0'))::uuid,'active',now()-interval '1 day',now()+interval '1 day',0,5,now()-make_interval(secs=>n)
 FROM generate_series(1,600) s CROSS JOIN generate_series(1,100) n`)
	exec(`INSERT INTO commerce_access_codes(school_id,status,starts_at,expires_at,current_uses,max_uses,updated_at)
 SELECT NULL,'active',now()-interval '1 day',now()+interval '1 day',0,5,now() FROM generate_series(1,1000)`)
	exec("ANALYZE commerce_access_codes")
	const school = "00000000-0000-7000-8000-000000000123"
	const indexName = "commerce_access_codes_school_updated_idx"
	type explainDocument struct {
		Plan          map[string]any `json:"Plan"`
		ExecutionTime float64        `json:"Execution Time"`
	}
	explain := func(q string) explainDocument {
		t.Helper()
		var raw []byte
		if err := db.QueryRow(ctx, "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) "+q, school).Scan(&raw); err != nil {
			t.Fatal(err)
		}
		var docs []explainDocument
		if err := json.Unmarshal(raw, &docs); err != nil || len(docs) != 1 {
			t.Fatalf("invalid explain %s: %v", raw, err)
		}
		return docs[0]
	}
	const listing = accessCodeSelect + " WHERE school_id=$1::uuid ORDER BY updated_at DESC,id DESC LIMIT 26 OFFSET 0"
	const summary = "SELECT count(*),count(*) FILTER (WHERE status='active' AND starts_at<=now() AND expires_at>now() AND current_uses<max_uses),COALESCE(sum(current_uses),0)::bigint,now() FROM commerce_access_codes WHERE school_id=$1::uuid"
	beforeList, beforeSummary := explain(listing), explain(summary)
	up, err := os.ReadFile("../../../../migrations/000114_school_access_codes_directory_index.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	down, err := os.ReadFile("../../../../migrations/000114_school_access_codes_directory_index.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	exec(string(up))
	afterList, afterSummary := explain(listing), explain(summary)
	planContains := func(doc explainDocument, name string) bool {
		raw, err := json.Marshal(doc.Plan)
		if err != nil {
			t.Fatal(err)
		}
		return strings.Contains(string(raw), name)
	}
	if planContains(beforeList, indexName) || planContains(beforeSummary, indexName) || !planContains(afterList, indexName) || !planContains(afterSummary, indexName) {
		t.Fatalf("unexpected planner paths: before list=%v,summary=%v after list=%v,summary=%v", beforeList.Plan, beforeSummary.Plan, afterList.Plan, afterSummary.Plan)
	}
	t.Logf("synthetic 61,000 rows scoped to 100 codes; list local execution %.3f -> %.3f ms, summary %.3f -> %.3f ms (not SLA)", beforeList.ExecutionTime, afterList.ExecutionTime, beforeSummary.ExecutionTime, afterSummary.ExecutionTime)
	exec(string(down))
	if planContains(explain(listing), indexName) {
		t.Fatal("index still used after exact down migration")
	}
	exec(string(up))
	if !planContains(explain(listing), indexName) {
		t.Fatal("index not used after reapply")
	}
	t.Log("ACTUAL_SCHOOL_ACCESS_CODE_INDEX_PLAN")
}
