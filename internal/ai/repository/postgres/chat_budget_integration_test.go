package postgres_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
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
)

type chatBudgetHTTPAuth struct{}

func (chatBudgetHTTPAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	if token != "10000000-0000-4000-8000-000000000001" {
		return identityapp.Authenticated{}, identityapp.ErrUnauthenticated
	}
	return identityapp.Authenticated{User: identity.User{ID: token, Roles: []identity.Role{identity.RoleStudent}}}, nil
}
func (chatBudgetHTTPAuth) VerifyCSRF(identityapp.Authenticated, string) error {
	return identityapp.ErrCSRF
}

func TestStudentChatDurableBudgetPostgres(t *testing.T) {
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
	schema := pgx.Identifier{fmt.Sprintf("ai_chat_safe_%d", time.Now().UnixNano())}.Sanitize()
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
		sql, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(sql)); e != nil {
			t.Fatalf("%s: %v", file, e)
		}
	}
	const a = "10000000-0000-4000-8000-000000000001"
	const b = "10000000-0000-4000-8000-000000000002"
	if _, err = db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash,status) VALUES($1,'a@example.invalid','A','hash','active'),($2,'b@example.invalid','B','hash','active')`, a, b); err != nil {
		t.Fatal(err)
	}
	repo, repo2 := airepo.New(db, nil), airepo.New(db2, nil)
	reset := func(t *testing.T, enabled bool) {
		t.Helper()
		if _, e := db.Exec(ctx, `TRUNCATE ai_generation_requests,ai_interactions,ai_usage_daily`); e != nil {
			t.Fatal(e)
		}
		if _, e := db.Exec(ctx, `UPDATE ai_provider_settings SET enabled=$1,model='fake' WHERE provider='gemini'`, enabled); e != nil {
			t.Fatal(e)
		}
	}
	daily := func(t *testing.T, scope, id string, wantRequests, wantTokens int) {
		t.Helper()
		var requests, tokens int
		e := db.QueryRow(ctx, `SELECT COALESCE(sum(request_count),0),COALESCE(sum(total_tokens),0) FROM ai_usage_daily WHERE scope_type=$1 AND scope_id=$2`, scope, id).Scan(&requests, &tokens)
		if e != nil || requests != wantRequests || tokens != wantTokens {
			t.Fatalf("%s/%s requests=%d tokens=%d want=%d/%d err=%v", scope, id, requests, tokens, wantRequests, wantTokens, e)
		}
	}
	svc := func(r *airepo.Repository, p *generationFakeProvider, global, user int) *aiapp.Service {
		return aiapp.NewService(r, nil, nil, p, aiapp.Config{GlobalDailyLimit: global, UserDailyLimit: user})
	}
	input := ai.StudentChatInput{Message: "رياضيات"}
	chat := func(t *testing.T, s *aiapp.Service, user string, wantFallback bool) {
		t.Helper()
		out, e := s.StudentChat(ctx, user, input)
		if e != nil || out.UsedFallback != wantFallback {
			t.Fatalf("fallback=%v want=%v err=%v", out.UsedFallback, wantFallback, e)
		}
	}
	t.Run("reservation_precedes_dispatch_and_user_denial_rolls_back_global", func(t *testing.T) {
		reset(t, true)
		p := &generationFakeProvider{response: "fake reply", entered: make(chan struct{}), release: make(chan struct{})}
		s1, s2 := svc(repo, p, 2, 1), svc(repo2, p, 2, 1)
		first := make(chan error, 1)
		go func() {
			out, e := s1.StudentChat(ctx, a, input)
			if e == nil && out.UsedFallback {
				e = errors.New("unexpected fallback")
			}
			first <- e
		}()
		select {
		case <-p.entered:
		case <-ctx.Done():
			t.Fatal("provider did not enter")
		}
		daily(t, "global", "*", 1, 0)
		daily(t, "user", a, 1, 0)
		chat(t, s2, a, true)
		daily(t, "global", "*", 1, 0)
		chat(t, s2, "", false)
		chat(t, s2, b, true)
		close(p.release)
		if e := <-first; e != nil {
			t.Fatal(e)
		}
		daily(t, "global", "*", 2, 20)
		daily(t, "user", a, 1, 10)
		daily(t, "user", b, 0, 0)
		daily(t, "capability", "tutor_chat", 2, 20)
		if n := p.calls.Load(); n != 2 {
			t.Fatalf("provider called %d times", n)
		}
	})
	t.Run("two_instances_global_cap_under_concurrent_guests_and_students", func(t *testing.T) {
		reset(t, true)
		p := &generationFakeProvider{response: "fake reply"}
		services := []*aiapp.Service{svc(repo, p, 5, 2), svc(repo2, p, 5, 2)}
		var wg sync.WaitGroup
		var served, fail atomic.Int32
		for i := 0; i < 30; i++ {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				user := []string{"", a, b}[i%3]
				out, e := services[i%2].StudentChat(ctx, user, input)
				if e != nil {
					fail.Add(1)
				} else if !out.UsedFallback {
					served.Add(1)
				}
			}(i)
		}
		wg.Wait()
		if served.Load() != 5 || p.calls.Load() != 5 || fail.Load() != 0 {
			t.Fatalf("served=%d provider=%d errors=%d", served.Load(), p.calls.Load(), fail.Load())
		}
		daily(t, "global", "*", 5, 50)
		var maxUser, pending, billable int
		if e := db.QueryRow(ctx, `SELECT COALESCE(max(request_count),0) FROM ai_usage_daily WHERE scope_type='user'`).Scan(&maxUser); e != nil {
			t.Fatal(e)
		}
		if e := db.QueryRow(ctx, `SELECT count(*) FILTER(WHERE status='pending'),count(*) FILTER(WHERE metadata->>'billable'='true') FROM ai_interactions WHERE capability='tutor_chat'`).Scan(&pending, &billable); e != nil {
			t.Fatal(e)
		}
		if maxUser > 2 || pending != 0 || billable != 5 {
			t.Fatalf("max user=%d pending=%d billable=%d", maxUser, pending, billable)
		}
	})
	t.Run("no_dispatch_refunded_once_and_disabled_provider_fallback_nonbillable", func(t *testing.T) {
		reset(t, false)
		p := &generationFakeProvider{response: "fake"}
		chat(t, svc(repo, p, 1, 1), a, true)
		daily(t, "global", "*", 0, 0)
		daily(t, "user", a, 0, 0)
		if p.calls.Load() != 0 {
			t.Fatal("disabled provider dispatched")
		}
		id, e := repo.ReserveChatBudget(ctx, ai.ChatBudgetReservation{UserID: a, GlobalLimit: 1, UserLimit: 1, RetentionUntil: time.Now().Add(time.Hour)})
		if e != nil {
			t.Fatal(e)
		}
		f := ai.ChatBudgetFinish{InteractionID: id, Status: ai.InteractionFallback, Provider: ai.ProviderNone, Model: "trusted-fallback"}
		if e = repo.FinishChatBudget(ctx, f); e != nil {
			t.Fatal(e)
		}
		if e = repo2.FinishChatBudget(ctx, f); e == nil {
			t.Fatal("reservation refunded twice")
		}
		daily(t, "global", "*", 0, 0)
	})
	t.Run("canceled_dispatched_request_keeps_debit", func(t *testing.T) {
		reset(t, true)
		p := &generationFakeProvider{response: "fake", entered: make(chan struct{}), release: make(chan struct{})}
		request, cancelRequest := context.WithCancel(ctx)
		done := make(chan error, 1)
		go func() {
			out, e := svc(repo, p, 1, 1).StudentChat(request, a, input)
			if e == nil && !out.UsedFallback {
				e = errors.New("canceled external response must fallback")
			}
			done <- e
		}()
		select {
		case <-p.entered:
		case <-ctx.Done():
			t.Fatal("dispatch did not enter")
		}
		cancelRequest()
		if e := <-done; e != nil {
			t.Fatal(e)
		}
		daily(t, "global", "*", 1, 0)
		chat(t, svc(repo2, p, 1, 1), "", true)
		if p.calls.Load() != 1 {
			t.Fatal("second provider dispatch exceeded cap")
		}
		var pending int
		if e := db.QueryRow(ctx, `SELECT count(*) FROM ai_interactions WHERE status='pending'`).Scan(&pending); e != nil || pending != 0 {
			t.Fatalf("pending=%d err=%v", pending, e)
		}
	})
	t.Run("generation_reservation_blocks_chat_and_midnight_finalization_uses_reserved_day", func(t *testing.T) {
		reset(t, true)
		now := time.Now().UTC()
		gen := ai.GenerationReservation{GenerationRequest: ai.GenerationRequest{ActorID: a, Key: "cross-budget", Fingerprint: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}, Provider: ai.ProviderGemini, Model: "fake", Day: now, GlobalLimit: 1, UserLimit: 1, RetentionUntil: now.Add(time.Hour)}
		ok, _, e := repo.ReserveGeneration(ctx, gen)
		if e != nil || !ok {
			t.Fatalf("generation reserve=%t err=%v", ok, e)
		}
		p := &generationFakeProvider{response: "fake"}
		chat(t, svc(repo2, p, 1, 1), b, true)
		if p.calls.Load() != 0 {
			t.Fatal("chat bypasses generation accounting")
		}
		reset(t, true)
		id, e := repo.ReserveChatBudget(ctx, ai.ChatBudgetReservation{UserID: a, GlobalLimit: 1, UserLimit: 1, RetentionUntil: now.Add(time.Hour)})
		if e != nil {
			t.Fatal(e)
		}
		// Simulate the reservation day crossing UTC midnight, entirely in this
		// isolated schema, before finalization. No service clock override.
		if _, e = db.Exec(ctx, `UPDATE ai_interactions SET created_at=created_at-interval '1 day' WHERE id=$1::uuid`, id); e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, `UPDATE ai_usage_daily SET day_key=day_key-1`); e != nil {
			t.Fatal(e)
		}
		if e = repo2.FinishChatBudget(ctx, ai.ChatBudgetFinish{InteractionID: id, Dispatched: true, Provider: ai.ProviderGemini, Model: "fake", Status: ai.InteractionSuccess, Usage: ai.ProviderUsage{InputTokens: 3, OutputTokens: 7, TotalTokens: 10}}); e != nil {
			t.Fatal(e)
		}
		var prev, today int
		if e = db.QueryRow(ctx, `SELECT COALESCE(sum(total_tokens) FILTER(WHERE day_key=(now() AT TIME ZONE 'UTC')::date-1),0),COALESCE(sum(total_tokens) FILTER(WHERE day_key=(now() AT TIME ZONE 'UTC')::date),0) FROM ai_usage_daily WHERE scope_type='global'`).Scan(&prev, &today); e != nil || prev != 10 || today != 0 {
			t.Fatalf("prior=%d today=%d err=%v", prev, today, e)
		}
	})
	t.Run("actual_http_guest_and_student_handlers_without_redis_share_budget", func(t *testing.T) {
		reset(t, true)
		p := &generationFakeProvider{response: "fake reply"}
		h1, h2 := aihttp.New(svc(repo, p, 2, 1), chatBudgetHTTPAuth{}), aihttp.New(svc(repo2, p, 2, 1), chatBudgetHTTPAuth{})
		request := func(h http.Handler, token string, wantFallback bool) {
			t.Helper()
			r := httptest.NewRequest(http.MethodPost, "/chat", strings.NewReader(`{"message":"رياضيات"}`))
			if token != "" {
				r.Header.Set("Authorization", "Bearer "+token)
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			var result ai.StudentChatResult
			if e := json.Unmarshal(w.Body.Bytes(), &result); w.Code != http.StatusOK || e != nil || result.UsedFallback != wantFallback || w.Header().Get("Cache-Control") != "private, no-store" {
				t.Fatalf("HTTP %d fallback=%v want=%v cache=%q err=%v", w.Code, result.UsedFallback, wantFallback, w.Header().Get("Cache-Control"), e)
			}
		}
		request(h1, a, false)
		request(h2, a, true)
		request(h2, "", false)
		request(h1, "", true)
		if p.calls.Load() != 2 {
			t.Fatal("HTTP handlers bypassed shared quota")
		}
		daily(t, "global", "*", 2, 20)
	})
	t.Run("finalization_failure_retains_pending_debit_and_blocks_next_chat", func(t *testing.T) {
		reset(t, true)
		if _, e := db.Exec(ctx, `CREATE FUNCTION reject_chat_finish() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic finalization failure'; END $$;
            CREATE TRIGGER reject_chat_finish BEFORE UPDATE ON ai_interactions FOR EACH ROW WHEN (OLD.capability='tutor_chat' AND OLD.status='pending') EXECUTE FUNCTION reject_chat_finish()`); e != nil {
			t.Fatal(e)
		}
		defer db.Exec(context.Background(), `DROP TRIGGER reject_chat_finish ON ai_interactions; DROP FUNCTION reject_chat_finish()`)
		p := &generationFakeProvider{response: "fake reply"}
		chat(t, svc(repo, p, 1, 1), a, false)
		chat(t, svc(repo2, p, 1, 1), "", true)
		daily(t, "global", "*", 1, 0)
		var pending int
		if e := db.QueryRow(ctx, `SELECT count(*) FROM ai_interactions WHERE status='pending' AND capability='tutor_chat'`).Scan(&pending); e != nil || pending != 1 || p.calls.Load() != 1 {
			t.Fatalf("pending=%d provider=%d err=%v", pending, p.calls.Load(), e)
		}
	})
	t.Run("deleted_user_does_not_restore_identity_or_double_refund", func(t *testing.T) {
		reset(t, true)
		id, e := repo.ReserveChatBudget(ctx, ai.ChatBudgetReservation{UserID: b, GlobalLimit: 1, UserLimit: 1, RetentionUntil: time.Now().Add(time.Hour)})
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, `DELETE FROM users WHERE id=$1::uuid`, b); e != nil {
			t.Fatal(e)
		}
		finish := ai.ChatBudgetFinish{InteractionID: id, Status: ai.InteractionFallback, Provider: ai.ProviderNone, Model: "trusted-fallback"}
		if e = repo2.FinishChatBudget(ctx, finish); e != nil {
			t.Fatal(e)
		}
		daily(t, "global", "*", 0, 0)
		daily(t, "capability", "tutor_chat", 0, 0)
		// The existing per-user debit is kept conservatively, but finalization
		// must never copy deleted identity back into an interaction or metadata.
		daily(t, "user", b, 1, 0)
		var anonymized bool
		if e = db.QueryRow(ctx, `SELECT user_id IS NULL AND NOT (metadata::text LIKE '%'||$2||'%') FROM ai_interactions WHERE id=$1::uuid`, id, b).Scan(&anonymized); e != nil || !anonymized {
			t.Fatalf("deleted identity restored: %v %v", anonymized, e)
		}
		if e = repo.FinishChatBudget(ctx, finish); e == nil {
			t.Fatal("deleted user reservation refunded twice")
		}
	})
	t.Run("failed_budget_store_never_dispatches", func(t *testing.T) {
		c, e := pgxpool.NewWithConfig(ctx, cfg.Copy())
		if e != nil {
			t.Fatal(e)
		}
		c.Close()
		p := &generationFakeProvider{response: "fake"}
		chat(t, svc(airepo.New(c, nil), p, 1, 1), a, true)
		if p.calls.Load() != 0 {
			t.Fatal("database failure allowed external dispatch")
		}
	})
}
