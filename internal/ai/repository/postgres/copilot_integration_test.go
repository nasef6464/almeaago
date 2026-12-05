package postgres_test

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	airepo "github.com/nasef6464/almeaago/internal/ai/repository/postgres"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	operationsapp "github.com/nasef6464/almeaago/internal/operations/application"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type noopLearning struct{}

func (noopLearning) GetReviewCard(context.Context, string, string) (learning.ReviewCard, error) {
	return learning.ReviewCard{}, nil
}

type noopQuestions struct{}

func (noopQuestions) ReviewBatch(context.Context, []question.ReviewRef) ([]question.ReviewProjection, error) {
	return nil, nil
}

type noopProviders struct{}

func (noopProviders) SecretConfigured(ai.Provider) bool { return false }
func (noopProviders) Call(context.Context, ai.ProviderSetting, string) (ai.ProviderCallResult, error) {
	return ai.ProviderCallResult{}, errors.New("must not call LLM in deterministic tool test")
}
func (noopProviders) CallMultimodal(context.Context, ai.ProviderSetting, string, *ai.ChatImageData, bool) (ai.ProviderCallResult, error) {
	return ai.ProviderCallResult{}, errors.New("must not call LLM in deterministic tool test")
}

func TestAdminCopilotToolsPostgresIntegration(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		dsn = os.Getenv("DATABASE_URL")
	}
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()

	schema := fmt.Sprintf("ai_copilot_test_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer root.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")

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

	const adminID = "10000000-0000-4000-8000-000000000001"
	if _, err = db.Exec(ctx, `
		INSERT INTO users (id, email, name, password_hash, status)
		VALUES ($1, 'copilot-admin@test.local', 'Copilot Admin', 'hash', 'active')
	`, adminID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `
		INSERT INTO ai_provider_settings (provider, enabled, model, base_url, priority, max_output_tokens, revision, updated_by)
		VALUES
			('gemini', true, 'gemini-2.5-flash', 'https://generativelanguage.googleapis.com', 10, 800, 1, $1),
			('openai', false, 'gpt-4o-mini', 'https://api.openai.com', 20, 800, 1, $1)
		ON CONFLICT (provider) DO UPDATE SET enabled = EXCLUDED.enabled
	`, adminID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `
		INSERT INTO ai_provider_health (provider, consecutive_failures, open_until, last_error)
		VALUES ('gemini', 2, now() + interval '5 minutes', 'timeout')
		ON CONFLICT (provider) DO UPDATE SET consecutive_failures = 2, open_until = now() + interval '5 minutes'
	`); err != nil {
		t.Fatal(err)
	}

	auditWriter := operationsrepo.NewAuditWriter()
	opsRepo := operationsrepo.NewRepository(db, nil, auditWriter)
	opsSvc := operationsapp.NewService(opsRepo, operationsapp.Config{Environment: "test"})
	aiRepo := airepo.New(db, auditWriter)
	aiSvc := aiapp.NewServiceWithOperations(aiRepo, noopLearning{}, noopQuestions{}, noopProviders{}, opsSvc, aiapp.Config{})

	admin := identity.User{ID: adminID, Email: "copilot-admin@test.local", Roles: []identity.Role{identity.RoleAdmin}}

	for _, toolName := range []string{
		"ops.readiness",
		"ops.audit.recent",
		"ops.observability.snapshot",
		"ops.integrations.status",
		"ai.interactions.recent_errors",
		"ai.circuit_breakers.dry_run_reset",
	} {
		res, err := aiSvc.AdminCopilot(ctx, admin, ai.AdminCopilotInput{Tool: toolName})
		if err != nil {
			t.Fatalf("tool %s failed: %v", toolName, err)
		}
		if res.Provider != ai.ProviderNone || res.Model != "deterministic-tool" {
			t.Fatalf("unexpected deterministic result for %s: %#v", toolName, res)
		}
	}

	if _, err := aiSvc.AdminCopilot(ctx, admin, ai.AdminCopilotInput{
		Tool:   "ops.audit.recent",
		Params: map[string]any{"limit": 1.5},
	}); !errors.Is(err, aiapp.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for fractional limit, got %v", err)
	}

	var interactionCount int
	err = db.QueryRow(ctx, `
		SELECT count(*)
		FROM ai_interactions
		WHERE user_id = $1 AND capability = 'admin_copilot' AND provider = 'none' AND model = 'deterministic-tool'
	`, adminID).Scan(&interactionCount)
	if err != nil {
		t.Fatal(err)
	}
	if interactionCount != 6 {
		t.Fatalf("expected 6 persisted admin_copilot interactions in Postgres, got %d", interactionCount)
	}
}
