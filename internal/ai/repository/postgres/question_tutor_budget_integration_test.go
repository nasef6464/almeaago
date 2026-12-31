package postgres_test

import (
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	airepo "github.com/nasef6464/almeaago/internal/ai/repository/postgres"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningrepo "github.com/nasef6464/almeaago/internal/learning/repository/postgres"
	questionrepo "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestQuestionTutorDurableBudgetPostgres(t *testing.T) {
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
	schema := pgx.Identifier{fmt.Sprintf("ai_tutor_safe_%d", time.Now().UnixNano())}.Sanitize()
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

	const path = "10000000-0000-4000-8000-000000000003"
	const subject = "10000000-0000-4000-8000-000000000004"
	const qid = "10000000-0000-4000-8000-000000000005"
	const cardA = "10000000-0000-4000-8000-000000000006"
	const cardB = "10000000-0000-4000-8000-000000000007"
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	for _, seed := range []struct {
		sql  string
		args []any
	}{
		{"INSERT INTO paths(id,code,name) VALUES($1,'TUTORPATH','path')", []any{path}},
		{"INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'TUTORSUB','subject')", []any{subject, path}},
		{"INSERT INTO questions(id,question_code,path_id,subject_id) VALUES($1,'TUTORQ',$2,$3)", []any{qid, path, subject}},
		{"INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1,1,'mcq','trusted question',0)", []any{qid}},
		{"INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,1,0,'yes')", []any{qid}},
		// Future next_review_at models cards eligible for full HelpSteps explanation; due-card blocking is covered in application tests.
		{"INSERT INTO review_cards(id,student_id,question_id,question_version,path_id,subject_id,next_review_at) VALUES($1,$2,$3,1,$4,$5,now() + interval '2 days'),($6,$7,$3,1,$4,$5,now() + interval '2 days')", []any{cardA, a, qid, path, subject, cardB, b}},
	} {
		if _, err = tx.Exec(ctx, seed.sql, seed.args...); err != nil {
			t.Fatal(err)
		}
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, "UPDATE ai_provider_settings SET enabled=true,model='fake' WHERE provider='gemini'"); err != nil {
		t.Fatal(err)
	}
	repo, repo2 := airepo.New(db, nil), airepo.New(db2, nil)
	provider := &generationFakeProvider{response: "fake reply"}
	service := aiapp.NewService(repo, learningrepo.New(db), questionrepo.New(db, nil), provider, aiapp.Config{GlobalDailyLimit: 20, UserDailyLimit: 20, PerMinuteLimit: 50})
	service2 := aiapp.NewService(repo2, learningrepo.New(db2), questionrepo.New(db2, nil), provider, aiapp.Config{GlobalDailyLimit: 20, UserDailyLimit: 20, PerMinuteLimit: 50})
	student := func(id string) identity.User {
		return identity.User{ID: id, Roles: []identity.Role{identity.RoleStudent}}
	}
	assist := func(s *aiapp.Service, user string, in ai.QuestionAssistInput, wantCache bool) {
		t.Helper()
		out, e := s.QuestionAssist(ctx, student(user), in)
		if e != nil || out.UsedFallback || out.CacheHit != wantCache {
			t.Fatalf("assist %+v err=%v wanted cache=%t", out, e, wantCache)
		}
	}
	assertCount := func(sql string, expected int) {
		t.Helper()
		var got int
		if e := db.QueryRow(ctx, sql).Scan(&got); e != nil || got != expected {
			t.Fatalf("%s got=%d want=%d err=%v", sql, got, expected, e)
		}
	}
	// Real learning and question repositories enforce card ownership before any cache lookup.
	if _, e := service.QuestionAssist(ctx, student(b), ai.QuestionAssistInput{ReviewCardID: cardA}); !errors.Is(e, aiapp.ErrNotFound) {
		t.Fatalf("foreign card err=%v", e)
	}
	if provider.calls.Load() != 0 {
		t.Fatal("foreign card dispatched")
	}
	for _, id := range []string{qid, "not-a-real-uuid"} {
		assist(service, a, ai.QuestionAssistInput{QuestionID: id, QuestionText: "direct text", HelpLevel: ai.HelpSteps}, false)
	}
	assertCount("SELECT count(*) FROM ai_question_assist_cache", 0)
	assertCount("SELECT count(*) FROM ai_interactions WHERE question_id IS NULL AND review_card_id IS NULL AND capability='question_tutor' AND status='success'", 2)
	assist(service, a, ai.QuestionAssistInput{ReviewCardID: cardA, HelpLevel: ai.HelpHint}, false)
	assist(service2, b, ai.QuestionAssistInput{ReviewCardID: cardB, HelpLevel: ai.HelpHint}, true)
	assist(service, a, ai.QuestionAssistInput{ReviewCardID: cardA, HelpLevel: ai.HelpHint, Message: "custom"}, false)
	assist(service2, b, ai.QuestionAssistInput{ReviewCardID: cardB, HelpLevel: ai.HelpHint, Message: "custom"}, false)
	assist(service, a, ai.QuestionAssistInput{ReviewCardID: cardA, HelpLevel: ai.HelpHint, Message: "custom"}, true)
	assertCount("SELECT count(*) FROM ai_question_assist_cache", 3)
	assertCount("SELECT request_count FROM ai_usage_daily WHERE scope_type='global'", 5)
	if _, err = db.Exec(ctx, "ALTER TABLE ai_question_assist_cache ADD CONSTRAINT simulated_cache_failure CHECK(false) NOT VALID"); err != nil {
		t.Fatal(err)
	}
	assist(service, a, ai.QuestionAssistInput{ReviewCardID: cardA, HelpLevel: ai.HelpSteps}, false)
	assertCount("SELECT request_count FROM ai_usage_daily WHERE scope_type='global'", 6)
	assertCount("SELECT count(*) FROM ai_interactions WHERE status='success' AND (metadata->>'billable')::boolean", 6)
	assertCount("SELECT total_tokens FROM ai_usage_daily WHERE scope_type='global'", 60)
	assertCount("SELECT count(*) FROM ai_interactions WHERE status='pending'", 0)
	id, e := repo.ReserveProviderBudget(ctx, ai.ProviderBudgetReservation{Capability: ai.BudgetQuestionTutor, UserID: a, GlobalLimit: 20, UserLimit: 20, RetentionUntil: time.Now().Add(time.Hour)})
	if e != nil {
		t.Fatal(e)
	}
	finish := ai.ProviderBudgetFinish{Capability: ai.BudgetTutorChat, InteractionID: id, Provider: ai.ProviderNone, Model: "fallback", Status: ai.InteractionFallback}
	if e = repo2.FinishProviderBudget(ctx, finish); e == nil {
		t.Fatal("wrong capability finalized question budget")
	}
	assertCount("SELECT request_count FROM ai_usage_daily WHERE scope_type='global'", 7)
	finish.Capability = ai.BudgetQuestionTutor
	if e = repo2.FinishProviderBudget(ctx, finish); e != nil {
		t.Fatal(e)
	}
	if e = repo2.FinishProviderBudget(ctx, finish); e == nil {
		t.Fatal("double refund")
	}
	assertCount("SELECT request_count FROM ai_usage_daily WHERE scope_type='global'", 6)
	for _, dispatched := range []bool{false, true} {
		id, e = repo.ReserveProviderBudget(ctx, ai.ProviderBudgetReservation{Capability: ai.BudgetQuestionTutor, UserID: a, GlobalLimit: 20, UserLimit: 20, RetentionUntil: time.Now().Add(time.Hour)})
		if e != nil {
			t.Fatal(e)
		}
		if e = repo2.FinishProviderBudget(ctx, ai.ProviderBudgetFinish{Capability: ai.BudgetQuestionTutor, InteractionID: id, Dispatched: dispatched, Provider: ai.ProviderNone, Model: "fake", Status: ai.InteractionError, ErrorCategory: "SENSITIVE_UNKNOWN_CATEGORY"}); e != nil {
			t.Fatal(e)
		}
	}
	assertCount("SELECT error_count FROM ai_usage_daily WHERE scope_type='global'", 1)
	assertCount("SELECT request_count FROM ai_usage_daily WHERE scope_type='global'", 7)
	assertCount("SELECT count(*) FROM ai_interactions WHERE error_category='SENSITIVE_UNKNOWN_CATEGORY'", 0)
	// Known no-dispatch refusals must not consume the short-minute attempt count.
	since := time.Now().Add(-time.Minute)
	before, e := repo.CountQuestionAssistSince(ctx, a, since)
	if e != nil {
		t.Fatal(e)
	}
	for _, category := range []string{"daily_budget_limited", "budget_unavailable", "cache_unavailable", "provider_not_dispatched"} {
		e = repo.InsertInteraction(ctx, ai.Interaction{UserID: a, Audience: "student", Endpoint: "/ai/question-assistant", Capability: "question_tutor", Provider: ai.ProviderNone, Model: "trusted-fallback", Status: ai.InteractionFallback, UsedFallback: true, ErrorCategory: category, Metadata: map[string]any{"billable": false}})
		if e != nil {
			t.Fatal(e)
		}
	}
	after, e := repo.CountQuestionAssistSince(ctx, a, since)
	if e != nil || after != before {
		t.Fatalf("nonbillable refusals count: before=%d after=%d err=%v", before, after, e)
	}
	t.Log("ACTUAL_QUESTION_TUTOR_DURABLE_BUDGET_AND_SCOPE")
}
