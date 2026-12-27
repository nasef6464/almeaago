package postgres_test

import (
	"context"
	"errors"
	"fmt"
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
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type generationFakeProvider struct {
	calls    atomic.Int32
	response string
	failure  error
	entered  chan struct{}
	release  chan struct{}
}

func (*generationFakeProvider) SecretConfigured(ai.Provider) bool { return true }
func (p *generationFakeProvider) Call(ctx context.Context, s ai.ProviderSetting, prompt string) (ai.ProviderCallResult, error) {
	return p.CallMultimodal(ctx, s, prompt, nil, true)
}
func (p *generationFakeProvider) CallMultimodal(ctx context.Context, _ ai.ProviderSetting, _ string, _ *ai.ChatImageData, _ bool) (ai.ProviderCallResult, error) {
	count := p.calls.Add(1)
	if p.entered != nil && count == 1 {
		close(p.entered)
		select {
		case <-p.release:
		case <-ctx.Done():
			return ai.ProviderCallResult{}, ctx.Err()
		}
	}
	return ai.ProviderCallResult{Text: p.response, Model: "fake", Usage: ai.ProviderUsage{InputTokens: 3, OutputTokens: 7, TotalTokens: 10}}, p.failure
}

func TestAssessmentGenerationDurableReservationPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	u, e := url.Parse(dsn)
	if e != nil || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost") {
		t.Fatal("requires loopback PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	root, e := pgxpool.New(ctx, dsn)
	if e != nil {
		t.Fatal(e)
	}
	defer root.Close()
	schema := pgx.Identifier{fmt.Sprintf("ai_generation_safe_%d", time.Now().UnixNano())}.Sanitize()
	if _, e = root.Exec(ctx, "CREATE SCHEMA "+schema); e != nil {
		t.Fatal(e)
	}
	defer root.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	cfg, e := pgxpool.ParseConfig(dsn)
	if e != nil {
		t.Fatal(e)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, e := pgxpool.NewWithConfig(ctx, cfg)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	files, e := filepath.Glob("../../../../migrations/*.up.sql")
	if e != nil {
		t.Fatal(e)
	}
	for _, f := range files {
		body, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(body)); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
	}
	downSQL, e := os.ReadFile("../../../../migrations/000106_ai_generation_requests.down.sql")
	if e != nil {
		t.Fatal(e)
	}
	upSQL, e := os.ReadFile("../../../../migrations/000106_ai_generation_requests.up.sql")
	if e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, string(downSQL)); e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, string(upSQL)); e != nil {
		t.Fatal(e)
	}
	const a = "10000000-0000-4000-8000-000000000001"
	const b = "10000000-0000-4000-8000-000000000002"
	if _, e = db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash,status) VALUES($1,'a@example.invalid','A','hash','active'),($2,'b@example.invalid','B','hash','active')`, a, b); e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, `UPDATE ai_provider_settings SET enabled=true,model='fake' WHERE provider='gemini'`); e != nil {
		t.Fatal(e)
	}
	actor := identity.User{ID: a, Roles: []identity.Role{identity.RoleAdmin}}
	other := identity.User{ID: b, Roles: []identity.Role{identity.RoleAdmin}}
	repo := airepo.New(db, nil)
	good := `[{"text":"q","options":["1","2","3","4"],"correctAnswer":2}]`
	newService := func(p *generationFakeProvider, limit int) *aiapp.Service {
		return aiapp.NewService(repo, nil, nil, p, aiapp.Config{GlobalDailyLimit: limit, UserDailyLimit: 100})
	}
	usage := func(scope, id string, wantRequests, wantTokens int) {
		t.Helper()
		var requests, tokens int
		if e := db.QueryRow(ctx, `SELECT request_count,total_tokens FROM ai_usage_daily WHERE scope_type=$1 AND scope_id=$2`, scope, id).Scan(&requests, &tokens); e != nil {
			t.Fatal(e)
		}
		if requests != wantRequests || tokens != wantTokens {
			t.Fatalf("%s %s usage got %d/%d want %d/%d", scope, id, requests, tokens, wantRequests, wantTokens)
		}
	}

	t.Run("same_key_concurrent_replay_scope_binding_and_actor_isolation", func(t *testing.T) {
		p := &generationFakeProvider{response: good, entered: make(chan struct{}), release: make(chan struct{})}
		s1, s2 := newService(p, 100), newService(p, 100)
		input := ai.GenerateAssessmentInput{RequestID: "same-key", PromptText: "one", PathID: "path-a", SubjectID: "subject-a"}
		first := make(chan error, 1)
		go func() { _, e := s1.GenerateAssessment(ctx, actor, input); first <- e }()
		select {
		case <-p.entered:
		case <-ctx.Done():
			t.Fatal("call did not begin")
		}
		usage("global", "*", 1, 0)
		if _, e := s2.GenerateAssessment(ctx, actor, input); !errors.Is(e, aiapp.ErrGenerationPending) {
			t.Fatalf("pending retry: %v", e)
		}
		changed := input
		changed.SubjectID = "subject-b"
		if _, e := s2.GenerateAssessment(ctx, actor, changed); !errors.Is(e, ai.ErrConflict) {
			t.Fatalf("modified-key retry: %v", e)
		}
		duplicate := input
		duplicate.RequestID = "new-key"
		if _, e := s2.GenerateAssessment(ctx, actor, duplicate); !errors.Is(e, aiapp.ErrGenerationPending) {
			t.Fatalf("pending same source different key: %v", e)
		}
		close(p.release)
		if e := <-first; e != nil {
			t.Fatal(e)
		}
		for _, retry := range []ai.GenerateAssessmentInput{input, {PromptText: input.PromptText, PathID: input.PathID, SubjectID: input.SubjectID}} {
			result, e := s2.GenerateAssessment(ctx, actor, retry)
			if e != nil || len(result.Questions) != 1 || result.Questions[0].CorrectAnswer != 2 {
				t.Fatalf("replay %+v %v", result, e)
			}
		}
		if p.calls.Load() != 1 {
			t.Fatalf("duplicate calls: %d", p.calls.Load())
		}
		usage("global", "*", 1, 10)
		// A different actor's key binds independently and never receives the first actor's data.
		if _, e := s2.GenerateAssessment(ctx, other, input); e != nil {
			t.Fatal(e)
		}
		if p.calls.Load() != 2 {
			t.Fatal("different actor did not dispatch independently")
		}
		usage("user", a, 1, 10)
		usage("user", b, 1, 10)
	})
	t.Run("distinct_inputs_at_global_limit", func(t *testing.T) {
		p := &generationFakeProvider{response: good}
		var wg sync.WaitGroup
		errs := make(chan error, 2)
		for i := 0; i < 2; i++ {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				_, e := newService(p, 3).GenerateAssessment(ctx, actor, ai.GenerateAssessmentInput{PromptText: fmt.Sprintf("distinct%d", i)})
				errs <- e
			}(i)
		}
		wg.Wait()
		close(errs)
		var successes, blocked int
		for e := range errs {
			if e == nil {
				successes++
			} else if errors.Is(e, aiapp.ErrGenerationBudget) {
				blocked++
			} else {
				t.Fatal(e)
			}
		}
		if successes != 1 || blocked != 1 || p.calls.Load() != 1 {
			t.Fatalf("success/block/calls: %d/%d/%d", successes, blocked, p.calls.Load())
		}
		usage("global", "*", 3, 30)
	})
	t.Run("malformed_answer_accounted_once_and_never_replayed", func(t *testing.T) {
		p := &generationFakeProvider{response: `[{"text":"bad","options":["1","2","3","4"]}]`}
		input := ai.GenerateAssessmentInput{RequestID: "bad", PromptText: "bad"}
		for i := 0; i < 2; i++ {
			if result, e := newService(p, 100).GenerateAssessment(ctx, actor, input); !errors.Is(e, aiapp.ErrGenerationOutput) || len(result.Questions) > 0 {
				t.Fatalf("malformed generation: %+v %v", result, e)
			}
		}
		if p.calls.Load() != 1 {
			t.Fatal("malformed output retried")
		}
		usage("global", "*", 4, 40)
	})
	t.Run("uncertain_failure_never_dispatches_on_retry_or_new_key", func(t *testing.T) {
		p := &generationFakeProvider{failure: context.DeadlineExceeded}
		input := ai.GenerateAssessmentInput{RequestID: "timed-out", PromptText: "timed-out"}
		for _, retry := range []ai.GenerateAssessmentInput{input, input, {RequestID: "fresh", PromptText: input.PromptText}} {
			if _, e := newService(p, 100).GenerateAssessment(ctx, actor, retry); !errors.Is(e, aiapp.ErrGenerationUncertain) {
				t.Fatalf("uncertain replay: %v", e)
			}
		}
		if p.calls.Load() != 1 {
			t.Fatal("uncertain outcome retried")
		}
		usage("global", "*", 5, 50)
	})
	t.Run("finalization_failure_preserves_dispatch_fence_and_reserved_count", func(t *testing.T) {
		if _, err := db.Exec(ctx, `CREATE FUNCTION reject_generation_finish() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic finalization failure'; END; $$;
CREATE TRIGGER reject_generation_finish BEFORE UPDATE ON ai_interactions FOR EACH ROW WHEN (OLD.capability='assessment_generator') EXECUTE FUNCTION reject_generation_finish();`); err != nil {
			t.Fatal(err)
		}
		defer db.Exec(ctx, `DROP TRIGGER reject_generation_finish ON ai_interactions; DROP FUNCTION reject_generation_finish()`)
		p := &generationFakeProvider{response: good}
		input := ai.GenerateAssessmentInput{RequestID: "finish-lost", PromptText: "finish-lost"}
		if _, err := newService(p, 100).GenerateAssessment(ctx, actor, input); !errors.Is(err, aiapp.ErrGenerationUncertain) {
			t.Fatalf("failed finalization: %v", err)
		}
		if _, err := newService(p, 100).GenerateAssessment(ctx, actor, input); !errors.Is(err, aiapp.ErrGenerationPending) {
			t.Fatalf("retry after failed finalization: %v", err)
		}
		if p.calls.Load() != 1 {
			t.Fatal("failed finalization retried")
		}
		usage("global", "*", 6, 50)
	})
	t.Run("user_limit_rolls_back_global_reservation", func(t *testing.T) {
		p := &generationFakeProvider{response: good}
		s := aiapp.NewService(repo, nil, nil, p, aiapp.Config{GlobalDailyLimit: 100, UserDailyLimit: 1})
		if _, err := s.GenerateAssessment(ctx, other, ai.GenerateAssessmentInput{PromptText: "user limit"}); !errors.Is(err, aiapp.ErrGenerationBudget) {
			t.Fatalf("user limit: %v", err)
		}
		if p.calls.Load() != 0 {
			t.Fatal("user limit dispatched")
		}
		usage("global", "*", 6, 50)
		usage("user", b, 1, 10)
	})
	t.Run("expired_response_is_purged_and_retry_never_dispatches", func(t *testing.T) {
		if _, err := db.Exec(ctx, `UPDATE ai_generation_requests SET result_expires_at=now()-interval '1 second' WHERE actor_id=$1 AND request_key='client-same-key'`, a); err != nil {
			t.Fatal(err)
		}
		p := &generationFakeProvider{response: good}
		input := ai.GenerateAssessmentInput{RequestID: "same-key", PromptText: "one", PathID: "path-a", SubjectID: "subject-a"}
		if _, err := newService(p, 100).GenerateAssessment(ctx, actor, input); !errors.Is(err, aiapp.ErrGenerationUncertain) {
			t.Fatalf("expired result: %v", err)
		}
		if p.calls.Load() != 0 {
			t.Fatal("expired retry dispatched")
		}
		var gone bool
		if err := db.QueryRow(ctx, `SELECT result IS NULL FROM ai_generation_requests WHERE actor_id=$1 AND request_key='client-same-key'`, a).Scan(&gone); err != nil || !gone {
			t.Fatalf("expired result not purged: %v %v", gone, err)
		}
	})
	t.Run("same_new_key_with_distinct_fingerprints_is_atomic", func(t *testing.T) {
		p := &generationFakeProvider{response: good}
		var wg sync.WaitGroup
		errs := make(chan error, 2)
		for i := 0; i < 2; i++ {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				_, err := newService(p, 7).GenerateAssessment(ctx, actor, ai.GenerateAssessmentInput{RequestID: "conflicting-key", PromptText: fmt.Sprintf("different%d", i)})
				errs <- err
			}(i)
		}
		wg.Wait()
		close(errs)
		var goodResults, conflicts int
		for err := range errs {
			if err == nil {
				goodResults++
			} else if errors.Is(err, ai.ErrConflict) {
				conflicts++
			} else {
				t.Fatal(err)
			}
		}
		if goodResults != 1 || conflicts != 1 || p.calls.Load() != 1 {
			t.Fatalf("results/conflicts/dispatches: %d/%d/%d", goodResults, conflicts, p.calls.Load())
		}
		usage("global", "*", 7, 60)
	})
	t.Run("proven_no_dispatch_refunds_budget_but_keeps_request_identity", func(t *testing.T) {
		now := time.Now().UTC()
		req := ai.GenerationRequest{ActorID: a, Key: "client-busy-proven", Fingerprint: strings.Repeat("a", 64)}
		acquired, _, err := repo.ReserveGeneration(ctx, ai.GenerationReservation{GenerationRequest: req, Provider: ai.ProviderGemini, Model: "fake", Day: now, GlobalLimit: 100, UserLimit: 100, RetentionUntil: now.Add(time.Hour)})
		if err != nil || !acquired {
			t.Fatalf("reserve: %v %v", acquired, err)
		}
		usage("global", "*", 8, 60)
		if err = repo.FinishGeneration(ctx, ai.GenerationFinish{GenerationRequest: req, Status: "not_dispatched"}); err != nil {
			t.Fatal(err)
		}
		usage("global", "*", 7, 60)
		prior, err := repo.FindGeneration(ctx, req, now)
		if err != nil || prior.Status != "not_dispatched" {
			t.Fatalf("busy replay: %+v %v", prior, err)
		}
		// New deliberate identity is permitted after proof of no dispatch.
		req.Key = "client-busy-new"
		acquired, _, err = repo.ReserveGeneration(ctx, ai.GenerationReservation{GenerationRequest: req, Provider: ai.ProviderGemini, Model: "fake", Day: now, GlobalLimit: 100, UserLimit: 100, RetentionUntil: now.Add(time.Hour)})
		if err != nil || !acquired {
			t.Fatalf("renewed reservation: %v %v", acquired, err)
		}
		if err = repo.FinishGeneration(ctx, ai.GenerationFinish{GenerationRequest: req, Status: "not_dispatched"}); err != nil {
			t.Fatal(err)
		}
		usage("global", "*", 7, 60)
	})
	// Durable outcome rows and accounting exist once per dispatch.
	var total, invalid, uncertain int
	if e = db.QueryRow(ctx, `SELECT count(*),count(*) FILTER (WHERE error_category='generation_invalid_output'),count(*) FILTER (WHERE error_category='generation_uncertain') FROM ai_interactions WHERE capability='assessment_generator'`).Scan(&total, &invalid, &uncertain); e != nil {
		t.Fatal(e)
	}
	if total != 9 || invalid != 1 || uncertain != 1 {
		t.Fatalf("interaction counts %d/%d/%d", total, invalid, uncertain)
	}
	if _, err := db.Exec(ctx, string(downSQL)); err == nil {
		t.Fatal("populated dispatch ledger must refuse rollback")
	}
}
