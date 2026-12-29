package operationshttp_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationsapp "github.com/nasef6464/almeaago/internal/operations/application"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	operationshttp "github.com/nasef6464/almeaago/internal/operations/transport/http"
	"github.com/nasef6464/almeaago/internal/platform/observability"
)

type stubAdminAuth struct{}

func (stubAdminAuth) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{
		User: identity.User{
			ID:    "10000000-0000-4000-8000-000000000001",
			Email: "ops-admin@test.local",
			Roles: []identity.Role{identity.RoleAdmin},
		},
	}, nil
}

func (stubAdminAuth) VerifyCSRF(identityapp.Authenticated, string) error { return nil }

func TestObservabilityHTTPPostgresIntegration(t *testing.T) {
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

	schema := fmt.Sprintf("ops_obs_test_%d", time.Now().UnixNano())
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

	metrics := observability.NewHTTPMetrics()
	auditWriter := operationsrepo.NewAuditWriter()
	repo := operationsrepo.NewRepository(db, nil, auditWriter)
	svc := operationsapp.NewService(repo, operationsapp.Config{
		Environment: "test",
		Metrics:     metrics,
	})

	r := chi.NewRouter()
	r.Use(metrics.Middleware, middleware.Recoverer)
	r.Get("/items/{id}/panic", func(_ http.ResponseWriter, _ *http.Request) {
		panic("simulated handler panic")
	})
	r.Mount("/api/v1/operations", operationshttp.New(svc, stubAdminAuth{}))

	panicRec := httptest.NewRecorder()
	r.ServeHTTP(panicRec, httptest.NewRequest(http.MethodGet, "/items/secret-42/panic?token=abc", nil))
	if panicRec.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500 from recovered panic, got %d", panicRec.Code)
	}

	obsRec := httptest.NewRecorder()
	r.ServeHTTP(obsRec, httptest.NewRequest(http.MethodGet, "/api/v1/operations/observability", nil))
	if obsRec.Code != http.StatusOK {
		t.Fatalf("expected 200 from observability endpoint, got %d: %s", obsRec.Code, obsRec.Body.String())
	}
	if got := obsRec.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Fatalf("expected Cache-Control private, no-store, got %q", got)
	}

	var snap operations.ObservabilitySnapshot
	if err := json.Unmarshal(obsRec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if !snap.CountsAvailable || snap.Counts == nil {
		t.Fatalf("expected available synthetic PostgreSQL counts: %+v", snap)
	}
	if !snap.Dependencies.Postgres {
		t.Fatalf("expected Postgres dependency healthy, got %#v", snap.Dependencies)
	}
	if snap.HTTP.Status5xx != 1 || snap.HTTP.InFlight != 1 || snap.HTTP.TotalRequests != 2 || snap.HTTP.ErrorRatePercent != 100 {
		t.Fatalf("expected Status5xx=1, InFlight=1 (current request), TotalRequests=2, ErrorRatePercent=100, got %#v", snap.HTTP)
	}
	triage := snap.HTTP.ErrorTriage
	if triage.SampleCount != 1 || triage.ServerResponses != 1 || len(triage.Groups) != 1 || triage.Groups[0].Path != "/items/{id}/panic" || triage.Groups[0].Status != 500 {
		t.Fatalf("expected redacted triage from actual handler: %+v", triage)
	}
	if len(snap.HTTP.RecentErrors) != 1 || snap.HTTP.RecentErrors[0].Path != "/items/{id}/panic" {
		t.Fatalf("expected redacted chi route pattern in recentErrors, got %#v", snap.HTTP.RecentErrors)
	}
}
