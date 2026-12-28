package application

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/nasef6464/almeaago/internal/ai/credential"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type credStoreStub struct {
	rows      []ai.ProviderCredential
	seq       int
	failures  []credFailure
	successes []string
	active    map[string]bool
}

type credFailure struct {
	id        string
	reason    string
	openUntil *time.Time
}

func (s *credStoreStub) ListProviderCredentials(_ context.Context, provider ai.Provider) ([]ai.ProviderCredential, error) {
	out := make([]ai.ProviderCredential, 0, len(s.rows))
	for _, r := range s.rows {
		if r.Provider == provider {
			out = append(out, r)
		}
	}
	return out, nil
}

func (s *credStoreStub) CreateProviderCredential(_ context.Context, _ string, provider ai.Provider, w ai.ProviderCredentialWrite) (ai.ProviderCredential, error) {
	s.seq++
	row := ai.ProviderCredential{
		ID:               fmt.Sprintf("00000000-0000-0000-0000-%012d", s.seq),
		Provider:         provider,
		Label:            w.Label,
		KeyHint:          w.Hint,
		SecretCiphertext: w.Ciphertext,
		Priority:         w.Priority,
		Enabled:          w.Enabled,
	}
	s.rows = append(s.rows, row)
	return row, nil
}

func (s *credStoreStub) UpdateProviderCredential(_ context.Context, _ string, provider ai.Provider, id string, u ai.ProviderCredentialUpdate) (ai.ProviderCredential, error) {
	for i := range s.rows {
		if s.rows[i].ID == id && s.rows[i].Provider == provider {
			s.rows[i].Label = u.Label
			s.rows[i].Priority = u.Priority
			s.rows[i].Enabled = u.Enabled
			if u.ResetFailures {
				s.rows[i].FailureCount = 0
				s.rows[i].LastError = ""
				s.rows[i].CooldownUntil = nil
			}
			return s.rows[i], nil
		}
	}
	return ai.ProviderCredential{}, ErrNotFound
}

func (s *credStoreStub) DeleteProviderCredential(_ context.Context, _ string, provider ai.Provider, id string) error {
	for i := range s.rows {
		if s.rows[i].ID == id && s.rows[i].Provider == provider {
			s.rows = append(s.rows[:i], s.rows[i+1:]...)
			return nil
		}
	}
	return ErrNotFound
}

func (s *credStoreStub) ClaimProviderCredential(_ context.Context, id string, provider ai.Provider, _, now time.Time) (ai.ProviderCredential, error) {
	for i := range s.rows {
		if s.rows[i].ID == id && s.rows[i].Provider == provider && !s.active[id] {
			if s.active == nil {
				s.active = make(map[string]bool)
			}
			s.active[id] = true
			s.rows[i].UpdatedAt = now
			return s.rows[i], nil
		}
	}
	return ai.ProviderCredential{}, ErrNotFound
}
func (s *credStoreStub) RecordProviderCredentialSuccess(_ context.Context, id string, now time.Time, _ time.Time) error {
	delete(s.active, id)
	s.successes = append(s.successes, id)
	for i := range s.rows {
		if s.rows[i].ID == id {
			s.rows[i].FailureCount = 0
			s.rows[i].CooldownUntil = nil
			s.rows[i].LastSuccessAt = &now
		}
	}
	return nil
}

func (s *credStoreStub) RecordProviderCredentialFailure(_ context.Context, id, reason string, openUntil *time.Time, _ time.Time, _ time.Time) error {
	delete(s.active, id)
	s.failures = append(s.failures, credFailure{id: id, reason: reason, openUntil: openUntil})
	for i := range s.rows {
		if s.rows[i].ID == id {
			s.rows[i].FailureCount++
			s.rows[i].LastError = reason
			s.rows[i].CooldownUntil = openUntil
		}
	}
	return nil
}

type rotatingProviderStub struct {
	seenSecrets []string
	errorsByKey map[string]error
	onCall      func(string)
}

func (p *rotatingProviderStub) SecretConfigured(ai.Provider) bool { return false }

func (p *rotatingProviderStub) Call(_ context.Context, setting ai.ProviderSetting, _ string) (ai.ProviderCallResult, error) {
	p.seenSecrets = append(p.seenSecrets, setting.CredentialSecret)
	if p.onCall != nil {
		p.onCall(setting.CredentialSecret)
	}
	if err, ok := p.errorsByKey[setting.CredentialSecret]; ok {
		return ai.ProviderCallResult{}, err
	}
	return ai.ProviderCallResult{Text: "OK", Model: setting.Model}, nil
}

func (p *rotatingProviderStub) CallMultimodal(ctx context.Context, setting ai.ProviderSetting, prompt string, _ *ai.ChatImageData, _ bool) (ai.ProviderCallResult, error) {
	return p.Call(ctx, setting, prompt)
}

func TestProviderCredentialRotationAndCooldowns(t *testing.T) {
	now := time.Date(2026, 12, 26, 16, 0, 0, 0, time.UTC)
	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	store := &credStoreStub{}
	repo := &repoStub{settings: []ai.ProviderSetting{
		{Provider: ai.ProviderGemini, Enabled: true, Model: "gemini-3.1-flash-lite"},
	}}
	prov := &rotatingProviderStub{errorsByKey: map[string]error{
		"key-quota-1111": errors.New("provider_http_429"),
		"key-auth-2222":  errors.New("provider_http_401"),
	}}
	service := &Service{repo: repo, providers: prov, cfg: Config{ProviderChainTimeout: 5 * time.Second}, now: func() time.Time { return now }}
	service.WithProviderCredentials(store, box)

	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}

	if _, err := service.CreateProviderCredential(context.Background(), student, ai.ProviderGemini, ProviderCredentialInput{RequestID: fmt.Sprintf("00000000-0000-0000-0000-%012d", store.seq+1), Label: "x", APIKey: "valid-key-9999"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("non-admin create must return ErrForbidden, got %v", err)
	}
	if _, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{RequestID: fmt.Sprintf("00000000-0000-0000-0000-%012d", store.seq+1), Label: "bad", APIKey: "has space 1234"}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("whitespace key must fail validation, got %v", err)
	}

	c1, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{RequestID: fmt.Sprintf("00000000-0000-0000-0000-%012d", store.seq+1), Label: "k1", APIKey: "key-quota-1111", Priority: 1})
	if err != nil {
		t.Fatal(err)
	}
	c2, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{RequestID: fmt.Sprintf("00000000-0000-0000-0000-%012d", store.seq+1), Label: "k2", APIKey: "key-auth-2222", Priority: 2})
	if err != nil {
		t.Fatal(err)
	}
	c3, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{RequestID: fmt.Sprintf("00000000-0000-0000-0000-%012d", store.seq+1), Label: "k3", APIKey: "key-good-3333", Priority: 3})
	if err != nil {
		t.Fatal(err)
	}
	if c1.KeyHint != "…1111" {
		t.Fatalf("unexpected key hint: %q", c1.KeyHint)
	}

	resp, err := service.callProviderChain(context.Background(), "hello")
	if err != nil {
		t.Fatalf("expected rotation to succeed on third key, got %v", err)
	}
	if resp.Text != "OK" {
		t.Fatalf("unexpected response: %#v", resp)
	}
	if len(prov.seenSecrets) != 3 || prov.seenSecrets[2] != "key-good-3333" {
		t.Fatalf("expected all 3 keys tried in priority order, got %v", prov.seenSecrets)
	}
	if len(store.failures) != 2 || store.failures[0].id != c1.ID || store.failures[1].id != c2.ID {
		t.Fatalf("expected failures recorded for c1 and c2, got %#v", store.failures)
	}
	if store.failures[0].openUntil == nil || store.failures[0].openUntil.Sub(now) != 30*time.Minute {
		t.Fatalf("expected 30m cooldown on 429, got %v", store.failures[0].openUntil)
	}
	if store.failures[1].openUntil == nil || store.failures[1].openUntil.Sub(now) != 24*time.Hour {
		t.Fatalf("expected 24h cooldown on 401, got %v", store.failures[1].openUntil)
	}
	if len(store.successes) != 1 || store.successes[0] != c3.ID {
		t.Fatalf("expected success recorded for c3, got %v", store.successes)
	}

	// Next call must skip cooling keys and go straight to c3.
	prov.seenSecrets = nil
	if _, err := service.callProviderChain(context.Background(), "again"); err != nil {
		t.Fatal(err)
	}
	if len(prov.seenSecrets) != 1 || prov.seenSecrets[0] != "key-good-3333" {
		t.Fatalf("cooling keys must be skipped, got %v", prov.seenSecrets)
	}
}

func TestProviderCredentialMissingCipherAndDecryptCooldown(t *testing.T) {
	now := time.Date(2026, 12, 26, 16, 0, 0, 0, time.UTC)
	store := &credStoreStub{rows: []ai.ProviderCredential{
		{ID: "00000000-0000-0000-0000-000000000099", Provider: ai.ProviderGemini, Label: "bad", SecretCiphertext: "v1:corrupted", Enabled: true, Priority: 1},
	}}
	prov := &rotatingProviderStub{}
	noCipher := &Service{providers: prov, credentialStore: store, now: func() time.Time { return now }}
	if noCipher.providerConfigured(context.Background(), ai.ProviderGemini) {
		t.Fatal("providerConfigured must be false when credential cipher is missing")
	}

	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	svc := &Service{providers: prov, now: func() time.Time { return now }}
	svc.WithProviderCredentials(store, box)
	_, err = svc.callProviderWithCredentials(context.Background(), ai.ProviderSetting{Provider: ai.ProviderGemini}, "test", nil, false, false)
	if err == nil || len(prov.seenSecrets) != 0 {
		t.Fatal("decrypt failure must not dispatch")
	}
	if len(store.failures) != 1 || store.failures[0].reason != "credential_decrypt_failed" || store.failures[0].openUntil == nil {
		t.Fatalf("expected decrypt failure recorded with bounded cooldown, got %#v", store.failures)
	}
}

func TestProviderCredentialAmbiguousFailureStopsChainAndDisabledKeyNotDispatched(t *testing.T) {
	now := time.Now().UTC()
	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	store := &credStoreStub{}
	prov := &rotatingProviderStub{errorsByKey: map[string]error{"synthetic-key-one": errors.New("provider_timeout")}}
	repo := &repoStub{settings: []ai.ProviderSetting{{Provider: ai.ProviderGemini, Enabled: true}, {Provider: ai.ProviderOpenAI, Enabled: true}}}
	svc := &Service{repo: repo, providers: prov, now: func() time.Time { return now }}
	svc.WithProviderCredentials(store, box)
	actor := identity.User{ID: "synthetic-admin", Roles: []identity.Role{identity.RoleAdmin}}
	for i, k := range []string{"synthetic-key-one", "synthetic-key-two", "synthetic-key-three"} {
		provider := ai.ProviderGemini
		if i == 2 {
			provider = ai.ProviderOpenAI
		}
		_, err := svc.CreateProviderCredential(context.Background(), actor, provider, ProviderCredentialInput{RequestID: fmt.Sprintf("00000000-0000-4000-8000-%012d", i+1), Label: "key", APIKey: k, Priority: i + 1})
		if err != nil {
			t.Fatal(err)
		}
	}
	if _, err := svc.callProviderChain(context.Background(), "test"); err == nil || len(prov.seenSecrets) != 1 {
		t.Fatal("ambiguous failure retried")
	}
	prov.seenSecrets = nil
	prov.errorsByKey["synthetic-key-one"] = errors.New("provider_http_429")
	prov.onCall = func(k string) {
		if k == "synthetic-key-one" {
			store.rows[1].Enabled = false
		}
	}
	if _, err := svc.callProviderWithCredentials(context.Background(), repo.settings[0], "test", nil, false, false); err == nil || len(prov.seenSecrets) != 1 {
		t.Fatal("disabled key dispatched during rotation")
	}
}

func TestProviderCredentialActiveCallExcludesSecondAndAmbiguousReleases(t *testing.T) {
	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	store := &credStoreStub{}
	prov := &rotatingProviderStub{errorsByKey: map[string]error{"synthetic-key-0001": errors.New("provider_timeout")}}
	service := &Service{providers: prov, now: time.Now}
	service.WithProviderCredentials(store, box)
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	_, err = service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{RequestID: "00000000-0000-4000-8000-000000000001", Label: "Test", APIKey: "synthetic-key-0001"})
	if err != nil {
		t.Fatal(err)
	}
	setting := ai.ProviderSetting{Provider: ai.ProviderGemini}
	prov.onCall = func(string) {
		if len(prov.seenSecrets) != 1 {
			t.Fatal("second dispatcher entered active provider")
		}
		_, nestedErr := service.callProviderWithCredentials(context.Background(), setting, "nested", nil, false, false)
		if !errors.Is(nestedErr, errProviderCredentialAttemptsUnavailable) {
			t.Fatalf("expected unavailable active claim: %v", nestedErr)
		}
	}
	_, err = service.callProviderWithCredentials(context.Background(), setting, "first", nil, false, false)
	if err == nil || err.Error() != "provider_timeout" || len(prov.seenSecrets) != 1 {
		t.Fatalf("ambiguous call must not retry: %v", err)
	}
	if len(store.active) != 0 {
		t.Fatal("ambiguous outcome did not release lease")
	}
	prov.onCall = nil
	delete(prov.errorsByKey, "synthetic-key-0001")
	if _, err = service.callProviderWithCredentials(context.Background(), setting, "later", nil, false, false); err != nil {
		t.Fatalf("later separate call did not recover: %v", err)
	}
}

// Ordinary overlap - every managed claim already held by another dispatcher -
// means the provider was never called, so it is retryable contention and must
// never count as a provider-wide failure. Regression for the P1 where
// provider_credential_attempts_unavailable incremented the breaker count and
// could open the circuit for healthy, occupied keys.
func TestProviderCredentialContentionDoesNotTripProviderBreaker(t *testing.T) {
	now := time.Date(2026, 12, 27, 8, 0, 0, 0, time.UTC)
	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	store := &credStoreStub{}
	prov := &rotatingProviderStub{errorsByKey: map[string]error{}}
	repo := &repoStub{settings: []ai.ProviderSetting{{
		Provider: ai.ProviderGemini,
		Enabled:  true,
		Model:    "test-model",
		Health:   ai.ProviderHealth{ConsecutiveFailures: 2},
	}}}
	service := &Service{
		repo:      repo,
		providers: prov,
		cfg:       Config{ProviderChainTimeout: 5 * time.Second, CircuitOpenFor: time.Minute},
		now:       func() time.Time { return now },
	}
	service.WithProviderCredentials(store, box)
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	cred, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{
		RequestID: "00000000-0000-4000-8000-000000000001", Label: "busy", APIKey: "synthetic-key-7777",
	})
	if err != nil {
		t.Fatal(err)
	}

	// Another dispatcher already holds the only claim: every attempt conflicts.
	store.active = map[string]bool{cred.ID: true}
	for attempt := 0; attempt < 3; attempt++ {
		_, chainErr := service.callProviderChain(context.Background(), "overlap")
		if chainErr == nil {
			t.Fatal("expected an all-claims-busy failure")
		}
		if !strings.Contains(chainErr.Error(), "provider_credential_attempts_unavailable") {
			t.Fatalf("contention must stay identifiable in the chain error: %v", chainErr)
		}
	}
	if len(prov.seenSecrets) != 0 {
		t.Fatalf("contention must not dispatch a provider call: %v", prov.seenSecrets)
	}
	if len(repo.failures) != 0 {
		t.Fatalf("all-claims-busy must not increment the provider breaker: %#v", repo.failures)
	}

	// A genuine provider failure must still count, so the guard cannot hide real outages.
	delete(store.active, cred.ID)
	prov.errorsByKey["synthetic-key-7777"] = errors.New("provider_http_429")
	if _, err := service.callProviderChain(context.Background(), "rate limited"); err == nil {
		t.Fatal("expected the provider failure to surface")
	}
	if len(repo.failures) != 1 || repo.failures[0].category != "provider_http_429" {
		t.Fatalf("real provider failures must still be recorded: %#v", repo.failures)
	}
	if repo.failures[0].openUntil == nil {
		t.Fatal("a third consecutive provider failure must still open the circuit")
	}
}

// The admin "test provider" probe goes through the same dispatch boundary, so a
// busy claim ring there must not count as a provider failure either.
func TestAdminProviderProbeContentionDoesNotTripProviderBreaker(t *testing.T) {
	now := time.Date(2026, 12, 27, 8, 0, 0, 0, time.UTC)
	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	store := &credStoreStub{}
	prov := &rotatingProviderStub{errorsByKey: map[string]error{}}
	repo := &repoStub{settings: []ai.ProviderSetting{{
		Provider: ai.ProviderGemini,
		Enabled:  true,
		Model:    "test-model",
		Health:   ai.ProviderHealth{ConsecutiveFailures: 2},
	}}}
	service := &Service{
		repo:      repo,
		providers: prov,
		cfg:       Config{ProviderChainTimeout: 5 * time.Second, CircuitOpenFor: time.Minute, GlobalDailyLimit: 10, UserDailyLimit: 10},
		now:       func() time.Time { return now },
	}
	service.WithProviderCredentials(store, box)
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	cred, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{
		RequestID: "00000000-0000-4000-8000-000000000002", Label: "busy", APIKey: "synthetic-key-8888",
	})
	if err != nil {
		t.Fatal(err)
	}
	store.active = map[string]bool{cred.ID: true}
	if _, err := service.TestProvider(context.Background(), admin, ai.ProviderGemini); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("expected ErrUnavailable from a busy probe, got %v", err)
	}
	if len(repo.failures) != 0 {
		t.Fatalf("a busy probe must not increment the provider breaker: %#v", repo.failures)
	}
	if repo.dailyGlobal.RequestCount != 0 || len(prov.seenSecrets) != 0 || len(repo.interactions) != 1 || repo.interactions[0].Metadata["billable"] != false {
		t.Fatalf("busy probe must refund the undispatched reservation: usage=%+v interactions=%+v", repo.dailyGlobal, repo.interactions)
	}
}

// Classification is by identity, not by message text: a provider error that
// merely repeats the contention wording must still count as a real provider
// failure, otherwise a provider could hide an outage behind a lookalike string.
func TestProviderCredentialLookalikeErrorIsNotContention(t *testing.T) {
	now := time.Date(2026, 12, 27, 8, 0, 0, 0, time.UTC)
	box, err := credential.NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	lookalike := errors.New("provider_credential_attempts_unavailable")
	if credentialAttemptsUnavailable(lookalike) {
		t.Fatal("a lookalike error must not be classified as claim contention")
	}
	if !credentialAttemptsUnavailable(fmt.Errorf("credential_claims_busy: %w", errProviderCredentialAttemptsUnavailable)) {
		t.Fatal("the wrapped contention error must still classify as contention")
	}
	if safeProviderRetry(lookalike) {
		t.Fatal("a lookalike error must not be treated as retryable contention")
	}

	store := &credStoreStub{}
	prov := &rotatingProviderStub{errorsByKey: map[string]error{"synthetic-key-9999": lookalike}}
	repo := &repoStub{settings: []ai.ProviderSetting{{
		Provider: ai.ProviderGemini,
		Enabled:  true,
		Model:    "test-model",
		Health:   ai.ProviderHealth{ConsecutiveFailures: 2},
	}}}
	service := &Service{
		repo:      repo,
		providers: prov,
		cfg:       Config{ProviderChainTimeout: 5 * time.Second, CircuitOpenFor: time.Minute},
		now:       func() time.Time { return now },
	}
	service.WithProviderCredentials(store, box)
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	if _, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{
		RequestID: "00000000-0000-4000-8000-000000000003", Label: "lookalike", APIKey: "synthetic-key-9999",
	}); err != nil {
		t.Fatal(err)
	}

	if _, err := service.callProviderChain(context.Background(), "lookalike"); err == nil {
		t.Fatal("expected the lookalike provider error to surface")
	}
	if len(prov.seenSecrets) != 1 {
		t.Fatalf("a lookalike error must not be retried as contention: %v", prov.seenSecrets)
	}
	if len(repo.failures) != 1 {
		t.Fatalf("a lookalike error must still count as a provider failure: %#v", repo.failures)
	}
	if !strings.Contains(repo.failures[0].category, "provider_credential_attempts_unavailable") {
		t.Fatalf("the real provider error must keep its own category: %#v", repo.failures[0])
	}
	if repo.failures[0].openUntil == nil {
		t.Fatal("a third consecutive real provider failure must still open the circuit")
	}
}
