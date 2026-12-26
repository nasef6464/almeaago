package postgres_test

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	"github.com/nasef6464/almeaago/internal/ai/credential"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	airepo "github.com/nasef6464/almeaago/internal/ai/repository/postgres"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestProviderCredentialIdempotencyAndFencingPostgres(t *testing.T) {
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
	schema := pgx.Identifier{fmt.Sprintf("qf11_safe_%d", time.Now().UnixNano())}.Sanitize()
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
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range files {
		body, e := os.ReadFile(f)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(body)); e != nil {
			t.Fatalf("%s: %v", f, e)
		}
	}
	// Empty rollback and upgrade preserve pre-existing provider settings.
	downSQL, e := os.ReadFile("../../../../migrations/000102_ai_provider_credentials.down.sql")
	if e != nil {
		t.Fatal(e)
	}
	upSQL, e := os.ReadFile("../../../../migrations/000102_ai_provider_credentials.up.sql")
	if e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, `UPDATE ai_provider_settings SET model='gemini-2.5-flash' WHERE provider='gemini'`); e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, string(downSQL)); e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, string(upSQL)); e != nil {
		t.Fatal(e)
	}
	var model string
	if e = db.QueryRow(ctx, `SELECT model FROM ai_provider_settings WHERE provider='gemini'`).Scan(&model); e != nil || model != "gemini-2.5-flash" {
		t.Fatalf("migration changed model: %q %v", model, e)
	}
	const adminID = "10000000-0000-4000-8000-000000000001"
	const secondID = "10000000-0000-4000-8000-000000000002"
	if _, err = db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash,status) VALUES($1,'admin1@example.invalid','Admin','hash','active'),($2,'admin2@example.invalid','Other','hash','active')`, adminID, secondID); err != nil {
		t.Fatal(err)
	}
	r := airepo.New(db, operationsrepo.NewAuditWriter())
	svc := aiapp.NewService(nil, nil, nil, nil, aiapp.Config{})
	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	svc.WithProviderCredentials(r, box)
	admin := identity.User{ID: adminID, Roles: []identity.Role{identity.RoleAdmin}}
	input := aiapp.ProviderCredentialInput{RequestID: "10000000-0000-4000-8000-000000000003", Label: "Synthetic", APIKey: "synthetic-test-key", Priority: 1}
	var wg sync.WaitGroup
	errs := make(chan error, 2)
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			row, e := svc.CreateProviderCredential(ctx, admin, ai.ProviderGemini, input)
			if e == nil && row.ID != input.RequestID {
				e = errors.New("wrong receipt id")
			}
			errs <- e
		}()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		if e != nil {
			t.Fatal(e)
		}
	}
	rows, err := r.ListProviderCredentials(ctx, ai.ProviderGemini)
	if err != nil || len(rows) != 1 {
		t.Fatalf("expected exactly one credential, %d %v", len(rows), err)
	}
	var count int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM audit_logs WHERE action='ai.provider_credential.create'`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("expected one audit, %d %v", count, err)
	}
	changed := input
	changed.APIKey = "synthetic-other-key"
	if _, e := svc.CreateProviderCredential(ctx, admin, ai.ProviderGemini, changed); !errors.Is(e, ai.ErrConflict) {
		t.Fatalf("different payload must conflict: %v", e)
	}
	other := admin
	other.ID = secondID
	if _, e := svc.CreateProviderCredential(ctx, other, ai.ProviderGemini, input); !errors.Is(e, ai.ErrConflict) {
		t.Fatalf("actor mismatch must conflict: %v", e)
	}
	if _, e := svc.CreateProviderCredential(ctx, admin, ai.ProviderOpenAI, input); !errors.Is(e, ai.ErrConflict) {
		t.Fatalf("provider mismatch must conflict: %v", e)
	}
	now := time.Now().UTC()
	type claimResult struct {
		credential ai.ProviderCredential
		err        error
	}
	claims := make(chan claimResult, 2)
	startClaims := make(chan struct{})
	for range 2 {
		go func() {
			<-startClaims
			got, err := r.ClaimProviderCredential(ctx, rows[0].ID, ai.ProviderGemini, rows[0].UpdatedAt, now)
			claims <- claimResult{got, err}
		}()
	}
	close(startClaims)
	var a ai.ProviderCredential
	winners := 0
	for range 2 {
		got := <-claims
		if got.err == nil {
			a = got.credential
			winners++
		} else if !errors.Is(got.err, ai.ErrNotFound) {
			t.Fatal(got.err)
		}
	}
	if winners != 1 {
		t.Fatalf("expected exactly one concurrent claim, got %d", winners)
	}
	// Another request has the latest row timestamp while A is in flight.
	// Both claim attempts must serialize independently of the caller's snapshot.
	var denied sync.WaitGroup
	denied.Add(1)
	go func() {
		defer denied.Done()
		_, claimErr := r.ClaimProviderCredential(ctx, a.ID, ai.ProviderGemini, a.UpdatedAt, now)
		if !errors.Is(claimErr, ai.ErrNotFound) {
			t.Errorf("active claim allowed a second dispatch: %v", claimErr)
		}
	}()
	denied.Wait()
	until := now.Add(time.Hour)
	if e = r.RecordProviderCredentialFailure(ctx, a.ID, "provider_http_429", &until, now, a.UpdatedAt); e != nil {
		t.Fatal(e)
	}
	if e = r.RecordProviderCredentialSuccess(ctx, a.ID, now, a.UpdatedAt); e != nil {
		t.Fatal(e)
	}
	rows, e = r.ListProviderCredentials(ctx, ai.ProviderGemini)
	if e != nil || rows[0].CooldownUntil == nil || !rows[0].CooldownUntil.Equal(until.Truncate(time.Microsecond)) {
		t.Fatal("authoritative 429 cooldown lost or stale success cleared cooldown")
	}
	if _, e = r.ClaimProviderCredential(ctx, a.ID, ai.ProviderGemini, rows[0].UpdatedAt, now); !errors.Is(e, ai.ErrNotFound) {
		t.Fatalf("cooling claim must reject: %v", e)
	}
	// Expiry simulates recovery after a crashed worker without sleeping.
	if _, e = db.Exec(ctx, `UPDATE ai_provider_credentials SET cooldown_until=NULL WHERE id=$1`, a.ID); e != nil {
		t.Fatal(e)
	}
	rows, _ = r.ListProviderCredentials(ctx, ai.ProviderGemini)
	crashed, e := r.ClaimProviderCredential(ctx, a.ID, ai.ProviderGemini, rows[0].UpdatedAt, now)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, `UPDATE ai_provider_credentials SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1`, a.ID); e != nil {
		t.Fatal(e)
	}
	recovered, e := r.ClaimProviderCredential(ctx, a.ID, ai.ProviderGemini, crashed.UpdatedAt, now)
	if e != nil {
		t.Fatal(e)
	}
	if e = r.RecordProviderCredentialSuccess(ctx, a.ID, now, crashed.UpdatedAt); e != nil {
		t.Fatal(e)
	}
	if _, e = r.ClaimProviderCredential(ctx, a.ID, ai.ProviderGemini, recovered.UpdatedAt, now); !errors.Is(e, ai.ErrNotFound) {
		t.Fatalf("stale completion released recovered lease: %v", e)
	}
	// A deliberate admin reset fences health results, but must not release an active claim.
	expectedReset := recovered.UpdatedAt
	reset, e := svc.UpdateProviderCredential(ctx, admin, ai.ProviderGemini, a.ID, aiapp.ProviderCredentialPatch{Label: "Changed", Priority: 1, Enabled: true, ResetFailures: true, ExpectedUpdatedAt: &expectedReset})
	if e != nil {
		t.Fatal(e)
	}
	if _, e = r.ClaimProviderCredential(ctx, a.ID, ai.ProviderGemini, reset.UpdatedAt, now); !errors.Is(e, ai.ErrNotFound) {
		t.Fatalf("admin reset released live lease: %v", e)
	}
	if e = r.RecordProviderCredentialFailure(ctx, a.ID, "provider_http_429", &until, now, recovered.UpdatedAt); e != nil {
		t.Fatal(e)
	}
	rows, e = r.ListProviderCredentials(ctx, ai.ProviderGemini)
	if e != nil || rows[0].FailureCount != 0 || rows[0].CooldownUntil != nil || rows[0].Label != "Changed" {
		t.Fatal("stale outcome overwrote admin reset")
	}
	latest, e := r.ClaimProviderCredential(ctx, a.ID, ai.ProviderGemini, rows[0].UpdatedAt, now)
	if e != nil {
		t.Fatalf("lease not released on completion: %v", e)
	}
	expectedDisable := latest.UpdatedAt
	disabled, e := svc.UpdateProviderCredential(ctx, admin, ai.ProviderGemini, a.ID, aiapp.ProviderCredentialPatch{Label: "Changed", Priority: 1, Enabled: false, ExpectedUpdatedAt: &expectedDisable})
	if e != nil {
		t.Fatal(e)
	}
	if e = r.RecordProviderCredentialFailure(ctx, a.ID, "provider_http_429", &until, now, latest.UpdatedAt); e != nil {
		t.Fatal(e)
	}
	rows, e = r.ListProviderCredentials(ctx, ai.ProviderGemini)
	if e != nil || rows[0].Enabled || rows[0].CooldownUntil == nil || !rows[0].UpdatedAt.After(disabled.UpdatedAt) {
		t.Fatal("disable was undone or relevant cooldown lost")
	}
	_, e = svc.UpdateProviderCredential(ctx, admin, ai.ProviderGemini, a.ID, aiapp.ProviderCredentialPatch{Label: "Synthetic", Priority: 1, Enabled: false})
	if !errors.Is(e, aiapp.ErrInvalidInput) {
		t.Fatalf("missing OCC accepted: %v", e)
	}
	expected := rows[0].UpdatedAt
	if _, e = svc.UpdateProviderCredential(ctx, admin, ai.ProviderGemini, a.ID, aiapp.ProviderCredentialPatch{Label: "Synthetic", Priority: 1, Enabled: false, ExpectedUpdatedAt: &expected}); e != nil {
		t.Fatal(e)
	}
	if e = svc.DeleteProviderCredential(ctx, admin, ai.ProviderGemini, a.ID); e != nil {
		t.Fatal(e)
	}
	if _, e = svc.CreateProviderCredential(ctx, admin, ai.ProviderGemini, input); !errors.Is(e, ai.ErrConflict) {
		t.Fatalf("deleted receipt replay must conflict: %v", e)
	}
	down, e := os.ReadFile("../../../../migrations/000102_ai_provider_credentials.down.sql")
	if e != nil {
		t.Fatal(e)
	}
	conn, e := db.Acquire(ctx)
	if e != nil {
		t.Fatal(e)
	}
	defer conn.Release()
	if _, e = conn.Exec(ctx, string(down)); e == nil {
		t.Fatal("receipt history must refuse rollback")
	}
	_, _ = conn.Exec(ctx, "ROLLBACK")
	if e = conn.QueryRow(ctx, `SELECT count(*) FROM ai_provider_credential_requests`).Scan(&count); e != nil || count != 1 {
		t.Fatal("rollback destroyed receipt")
	}
}
