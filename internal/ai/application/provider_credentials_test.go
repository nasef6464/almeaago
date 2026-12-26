package application

import (
	"context"
	"errors"
	"fmt"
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

func (s *credStoreStub) RecordProviderCredentialSuccess(_ context.Context, id string, now time.Time) error {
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

func (s *credStoreStub) RecordProviderCredentialFailure(_ context.Context, id, reason string, openUntil *time.Time, _ time.Time) error {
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
}

func (p *rotatingProviderStub) SecretConfigured(ai.Provider) bool { return false }

func (p *rotatingProviderStub) Call(_ context.Context, setting ai.ProviderSetting, _ string) (ai.ProviderCallResult, error) {
	p.seenSecrets = append(p.seenSecrets, setting.CredentialSecret)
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
	box, err := credential.NewBox("unit-test-master-key")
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

	if _, err := service.CreateProviderCredential(context.Background(), student, ai.ProviderGemini, ProviderCredentialInput{Label: "x", APIKey: "valid-key-9999"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("non-admin create must return ErrForbidden, got %v", err)
	}
	if _, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{Label: "bad", APIKey: "has space 1234"}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("whitespace key must fail validation, got %v", err)
	}

	c1, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{Label: "k1", APIKey: "key-quota-1111", Priority: 1})
	if err != nil {
		t.Fatal(err)
	}
	c2, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{Label: "k2", APIKey: "key-auth-2222", Priority: 2})
	if err != nil {
		t.Fatal(err)
	}
	c3, err := service.CreateProviderCredential(context.Background(), admin, ai.ProviderGemini, ProviderCredentialInput{Label: "k3", APIKey: "key-good-3333", Priority: 3})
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

	box, err := credential.NewBox("unit-test-master-key")
	if err != nil {
		t.Fatal(err)
	}
	svc := &Service{providers: prov, now: func() time.Time { return now }}
	svc.WithProviderCredentials(store, box)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	attempts, err := svc.activeProviderCredentialAttempts(ctx, ai.ProviderGemini, now)
	if err != nil || len(attempts) != 0 {
		t.Fatalf("expected 0 attempts on decrypt error, got len=%d err=%v", len(attempts), err)
	}
	if len(store.failures) != 1 || store.failures[0].reason != "credential_decrypt_failed" || store.failures[0].openUntil == nil {
		t.Fatalf("expected decrypt failure recorded with bounded cooldown, got %#v", store.failures)
	}
}
