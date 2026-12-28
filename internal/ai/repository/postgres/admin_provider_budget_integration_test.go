package postgres_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	airepo "github.com/nasef6464/almeaago/internal/ai/repository/postgres"
	aihttp "github.com/nasef6464/almeaago/internal/ai/transport/http"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

const budgetAdminA = "10000000-0000-4000-8000-000000000001"
const budgetAdminB = "10000000-0000-4000-8000-000000000002"
const budgetStudent = "10000000-0000-4000-8000-000000000003"

type adminBudgetOps struct{}

func (adminBudgetOps) Readiness(context.Context, identity.User) (operations.Readiness, error) {
	return operations.Readiness{Status: "ready", Dependencies: operations.DependencyHealth{Postgres: true}}, nil
}

type adminBudgetAuth struct{}

func (adminBudgetAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	user := identity.User{ID: token}
	switch token {
	case budgetAdminA, budgetAdminB:
		user.Roles = []identity.Role{identity.RoleAdmin}
	case budgetStudent:
		user.Roles = []identity.Role{identity.RoleStudent}
	default:
		return identityapp.Authenticated{}, identityapp.ErrUnauthenticated
	}
	return identityapp.Authenticated{User: user}, nil
}
func (adminBudgetAuth) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "test-csrf" {
		return identityapp.ErrCSRF
	}
	return nil
}

// Real isolated PostgreSQL, two independent DB pools, local synthetic provider.
func TestAdminProviderDurableBudgetPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	u, err := url.Parse(dsn)
	if err != nil || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost") {
		t.Fatal("requires loopback PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	schema := pgx.Identifier{fmt.Sprintf("ai_admin_budget_%d", time.Now().UnixNano())}.Sanitize()
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer root.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db2, err := pgxpool.NewWithConfig(ctx, cfg.Copy())
	if err != nil {
		t.Fatal(err)
	}
	defer db2.Close()
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range files {
		body, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(body)); e != nil {
			t.Fatalf("%s: %v", file, e)
		}
	}
	if _, err = db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash,status) VALUES($1,'admin1@example.invalid','A','hash','active'),($2,'admin2@example.invalid','B','hash','active'),($3,'student@example.invalid','C','hash','active')`, budgetAdminA, budgetAdminB, budgetStudent); err != nil {
		t.Fatal(err)
	}
	repo, repo2 := airepo.New(db, nil), airepo.New(db2, nil)
	reset := func(t *testing.T, enabled bool) {
		t.Helper()
		if _, e := db.Exec(ctx, `TRUNCATE ai_generation_requests,ai_interactions,ai_usage_daily`); e != nil {
			t.Fatal(e)
		}
		if _, e := db.Exec(ctx, `UPDATE ai_provider_settings SET enabled=(provider='gemini' AND $1),model='fake';`, enabled); e != nil {
			t.Fatal(e)
		}
		if _, e := db.Exec(ctx, `DELETE FROM ai_provider_health`); e != nil {
			t.Fatal(e)
		}
	}
	daily := func(t *testing.T, scope, id string, req, tokens int) {
		t.Helper()
		var r, n int
		e := db.QueryRow(ctx, `SELECT COALESCE(sum(request_count),0),COALESCE(sum(total_tokens),0) FROM ai_usage_daily WHERE scope_type=$1 AND scope_id=$2`, scope, id).Scan(&r, &n)
		if e != nil || r != req || n != tokens {
			t.Fatalf("%s/%s %d/%d want %d/%d err=%v", scope, id, r, n, req, tokens, e)
		}
	}
	user := func(id string) identity.User {
		return identity.User{ID: id, Roles: []identity.Role{identity.RoleAdmin}}
	}
	student := identity.User{ID: budgetStudent, Roles: []identity.Role{identity.RoleStudent}}
	svc := func(r *airepo.Repository, p *generationFakeProvider, g, u int) *aiapp.Service {
		return aiapp.NewServiceWithOperations(r, nil, nil, p, adminBudgetOps{}, aiapp.Config{GlobalDailyLimit: g, UserDailyLimit: u})
	}
	t.Run("paid_copilot_and_manual_probe_share_user_global_budget_and_http_429", func(t *testing.T) {
		reset(t, true)
		p := &generationFakeProvider{response: "synthetic ok"}
		s1, s2 := svc(repo, p, 2, 1), svc(repo2, p, 2, 1)
		h := aihttp.New(s2, adminBudgetAuth{})
		request := func(token, csrf string, want int) {
			t.Helper()
			r := httptest.NewRequest(http.MethodPost, "/admin/providers/gemini/test", nil)
			r.Header.Set("Authorization", "Bearer "+token)
			r.Header.Set("X-CSRF-Token", csrf)
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != want {
				t.Fatalf("manual probe HTTP %d want %d body=%s", w.Code, want, w.Body.String())
			}
		}
		out, e := s1.AdminCopilot(ctx, user(budgetAdminA), ai.AdminCopilotInput{Message: "check"})
		if e != nil || out.UsedFallback {
			t.Fatalf("copilot fallback=%v err=%v", out.UsedFallback, e)
		}
		daily(t, "global", "*", 1, 10)
		daily(t, "user", budgetAdminA, 1, 10)
		request(budgetAdminA, "test-csrf", 429)
		daily(t, "global", "*", 1, 10)
		request(budgetStudent, "test-csrf", 403)
		request(budgetAdminB, "wrong", 403)
		request(budgetAdminB, "test-csrf", 200)
		daily(t, "global", "*", 2, 20)
		request(budgetAdminB, "test-csrf", 429)
		if p.calls.Load() != 2 {
			t.Fatalf("provider calls=%d", p.calls.Load())
		}
		daily(t, "capability", "admin_copilot", 1, 10)
		daily(t, "capability", "provider_health", 1, 10)
		if _, e = db.Exec(ctx, `UPDATE ai_provider_health SET consecutive_failures=2,last_error='unchanged' WHERE provider='gemini'`); e != nil {
			t.Fatal(e)
		}
		request(budgetAdminA, "test-csrf", 429)
		var failures int
		var category string
		if e = db.QueryRow(ctx, `SELECT consecutive_failures,last_error FROM ai_provider_health WHERE provider='gemini'`).Scan(&failures, &category); e != nil || failures != 2 || category != "unchanged" {
			t.Fatalf("health mutated on quota: %d %s %v", failures, category, e)
		}
		out, e = s2.AdminCopilot(ctx, user(budgetAdminB), ai.AdminCopilotInput{Tool: "ops.readiness"})
		if e != nil || out.Model != "deterministic-tool" || out.UsedFallback {
			t.Fatalf("deterministic tool failed: %+v err=%v", out, e)
		}
		daily(t, "global", "*", 2, 20)
		if p.calls.Load() != 2 {
			t.Fatalf("deterministic tool dispatched: %d", p.calls.Load())
		}
		var pending, paid int
		if e = db.QueryRow(ctx, `SELECT count(*) FILTER(WHERE status='pending'),count(*) FILTER(WHERE metadata->>'billable'='true') FROM ai_interactions`).Scan(&pending, &paid); e != nil || pending != 0 || paid != 2 {
			t.Fatalf("pending %d paid %d err=%v", pending, paid, e)
		}
	})
	t.Run("generation_chat_tutor_copilot_manual_cross_pool_global_limit", func(t *testing.T) {
		reset(t, true)
		p := &generationFakeProvider{response: "synthetic ok"}
		s1, s2 := svc(repo, p, 5, 2), svc(repo2, p, 5, 2)
		now := time.Now().UTC()
		ok, _, e := repo.ReserveGeneration(ctx, ai.GenerationReservation{GenerationRequest: ai.GenerationRequest{ActorID: budgetAdminA, Key: "mixed-ai", Fingerprint: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}, Provider: ai.ProviderGemini, Model: "fake", Day: now, GlobalLimit: 5, UserLimit: 2, RetentionUntil: now.Add(time.Hour)})
		if e != nil || !ok {
			t.Fatalf("generation reserve=%t err=%v", ok, e)
		}
		daily(t, "global", "*", 1, 0)
		var wg sync.WaitGroup
		var served, unexpected atomic.Int32
		for i := 0; i < 30; i++ {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				s := []*aiapp.Service{s1, s2}[i%2]
				switch i % 4 {
				case 0:
					out, e := s.StudentChat(ctx, "", ai.StudentChatInput{Message: "hi"})
					if e != nil {
						unexpected.Add(1)
					} else if !out.UsedFallback {
						served.Add(1)
					}
				case 1:
					out, e := s.AdminCopilot(ctx, user(budgetAdminA), ai.AdminCopilotInput{Message: "check"})
					if e != nil {
						unexpected.Add(1)
					} else if !out.UsedFallback {
						served.Add(1)
					}
				case 2:
					_, e := s.TestProvider(ctx, user(budgetAdminB), ai.ProviderGemini)
					if e == nil {
						served.Add(1)
					} else if !errors.Is(e, ai.ErrProviderBudget) {
						unexpected.Add(1)
					}
				case 3:
					out, e := s.QuestionAssist(ctx, student, ai.QuestionAssistInput{QuestionText: fmt.Sprintf("unique question %d", i), HelpLevel: ai.HelpHint})
					if e != nil {
						unexpected.Add(1)
					} else if !out.UsedFallback {
						served.Add(1)
					}
				}
			}(i)
		}
		wg.Wait()
		if served.Load() != 4 || p.calls.Load() != 4 || unexpected.Load() != 0 {
			t.Fatalf("served=%d calls=%d errors=%d", served.Load(), p.calls.Load(), unexpected.Load())
		}
		daily(t, "global", "*", 5, 40)
		var maxUser int
		if e = db.QueryRow(ctx, `SELECT COALESCE(max(request_count),0) FROM ai_usage_daily WHERE scope_type='user'`).Scan(&maxUser); e != nil || maxUser > 2 {
			t.Fatalf("user quota %d err=%v", maxUser, e)
		}
	})
	t.Run("dispatched_probe_failure_keeps_debit_and_error_count", func(t *testing.T) {
		reset(t, true)
		p := &generationFakeProvider{failure: errors.New("provider_http_500")}
		s := svc(repo, p, 1, 1)
		if _, e := s.TestProvider(ctx, user(budgetAdminA), ai.ProviderGemini); !errors.Is(e, aiapp.ErrUnavailable) {
			t.Fatalf("failure probe result: %v", e)
		}
		daily(t, "global", "*", 1, 0)
		var n int
		if e := db.QueryRow(ctx, `SELECT COALESCE(sum(error_count),0) FROM ai_usage_daily WHERE scope_type='global'`).Scan(&n); e != nil || n != 1 {
			t.Fatalf("dispatched failure error count=%d err=%v", n, e)
		}
		if _, e := s.TestProvider(ctx, user(budgetAdminB), ai.ProviderGemini); !errors.Is(e, ai.ErrProviderBudget) {
			t.Fatalf("failed request did not retain quota: %v", e)
		}
		if p.calls.Load() != 1 {
			t.Fatalf("unexpected provider calls: %d", p.calls.Load())
		}
	})
	t.Run("disabled_provider_manual_probe_is_metered_and_store_failure_never_dispatches", func(t *testing.T) {
		reset(t, false)
		p := &generationFakeProvider{response: "synthetic ok"}
		s := svc(repo, p, 1, 1)
		if _, e := s.TestProvider(ctx, user(budgetAdminA), ai.ProviderGemini); e != nil {
			t.Fatalf("explicit manual probe of configured disabled provider failed: %v", e)
		}
		daily(t, "global", "*", 1, 10)
		if _, e := s.TestProvider(ctx, user(budgetAdminB), ai.ProviderGemini); !errors.Is(e, ai.ErrProviderBudget) {
			t.Fatalf("quota probe result: %v", e)
		}
		if p.calls.Load() != 1 {
			t.Fatalf("unexpected probe count: %d", p.calls.Load())
		}
		reset(t, true)
		if _, e := db.Exec(ctx, `ALTER TABLE ai_usage_daily ADD CONSTRAINT synthetic_budget_failure CHECK (request_count=0)`); e != nil {
			t.Fatal(e)
		}
		defer db.Exec(ctx, `ALTER TABLE ai_usage_daily DROP CONSTRAINT synthetic_budget_failure`)
		if _, e := s.TestProvider(ctx, user(budgetAdminA), ai.ProviderGemini); !errors.Is(e, aiapp.ErrUnavailable) {
			t.Fatalf("storage failure probe result: %v", e)
		}
		out, e := s.AdminCopilot(ctx, user(budgetAdminA), ai.AdminCopilotInput{Message: "check"})
		if e != nil || !out.UsedFallback || p.calls.Load() != 1 {
			t.Fatalf("storage failure fallback=%v calls=%d err=%v", out.UsedFallback, p.calls.Load(), e)
		}
		daily(t, "global", "*", 0, 0)
	})
}
