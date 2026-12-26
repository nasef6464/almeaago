package application

import (
	"context"
	"errors"
	"strings"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

const (
	providerCredentialDefaultPriority = 100
	providerCredentialMaxLabel        = 80
	providerCredentialMinKeyLength    = 8
	providerCredentialMaxKeyLength    = 400
	providerCredentialQuotaCooldown   = 30 * time.Minute
	providerCredentialAuthCooldown    = 24 * time.Hour
	providerCredentialDecryptCooldown = 30 * time.Minute
)

type ProviderCredentialInput struct {
	Label    string
	APIKey   string
	Priority int
}

type ProviderCredentialPatch struct {
	Label             string
	Priority          int
	Enabled           bool
	ResetFailures     bool
	ExpectedUpdatedAt *time.Time
}

type ProviderCredentialStore interface {
	ListProviderCredentials(context.Context, ai.Provider) ([]ai.ProviderCredential, error)
	CreateProviderCredential(context.Context, string, ai.Provider, ai.ProviderCredentialWrite) (ai.ProviderCredential, error)
	UpdateProviderCredential(context.Context, string, ai.Provider, string, ai.ProviderCredentialUpdate) (ai.ProviderCredential, error)
	DeleteProviderCredential(context.Context, string, ai.Provider, string) error
	RecordProviderCredentialSuccess(context.Context, string, time.Time) error
	RecordProviderCredentialFailure(context.Context, string, string, *time.Time, time.Time) error
}

type CredentialCipher interface {
	Encrypt(provider, plaintext string) (string, error)
	Decrypt(provider, ciphertext string) (string, error)
}

// WithProviderCredentials wires the optional server-managed key ring. When it
// is absent (for example focused unit tests), env-based provider keys continue
// to work exactly as before.
func (s *Service) WithProviderCredentials(store ProviderCredentialStore, cipher CredentialCipher) {
	s.credentialStore = store
	s.credentialCipher = cipher
}

func credentialCapableProvider(provider ai.Provider) bool {
	switch provider {
	case ai.ProviderGemini, ai.ProviderOpenRouter, ai.ProviderQwen, ai.ProviderDeepSeek, ai.ProviderOpenAI:
		return true
	default:
		return false
	}
}

func validCredentialID(id string) bool {
	if len(id) != 36 {
		return false
	}
	for i, char := range id {
		if i == 8 || i == 13 || i == 18 || i == 23 {
			if char != '-' {
				return false
			}
			continue
		}
		if !((char >= '0' && char <= '9') || (char >= 'a' && char <= 'f') || (char >= 'A' && char <= 'F')) {
			return false
		}
	}
	return true
}

func normalizeCredentialLabel(raw string) (string, bool) {
	label := strings.TrimSpace(raw)
	if label == "" || len([]rune(label)) > providerCredentialMaxLabel {
		return "", false
	}
	return label, true
}

func hintForAPIKey(key string) string {
	runes := []rune(key)
	if len(runes) <= 4 {
		return "****"
	}
	return "…" + string(runes[len(runes)-4:])
}

func credentialCooldown(err error, now time.Time) *time.Time {
	category := errorCategory(err)
	var until time.Time
	switch {
	case strings.HasPrefix(category, "provider_http_429"):
		until = now.Add(providerCredentialQuotaCooldown)
	case strings.HasPrefix(category, "provider_http_401"), strings.HasPrefix(category, "provider_http_403"):
		until = now.Add(providerCredentialAuthCooldown)
	default:
		return nil
	}
	return &until
}

func (s *Service) AdminProviderCredentials(
	ctx context.Context,
	actor identity.User,
	provider ai.Provider,
) ([]ai.ProviderCredential, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, ErrForbidden
	}
	if !credentialCapableProvider(provider) || s.credentialStore == nil {
		return nil, ErrInvalidInput
	}
	return s.credentialStore.ListProviderCredentials(ctx, provider)
}

func (s *Service) CreateProviderCredential(
	ctx context.Context,
	actor identity.User,
	provider ai.Provider,
	input ProviderCredentialInput,
) (ai.ProviderCredential, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return ai.ProviderCredential{}, ErrForbidden
	}
	if !credentialCapableProvider(provider) || s.credentialStore == nil || s.credentialCipher == nil {
		return ai.ProviderCredential{}, ErrUnavailable
	}
	label, ok := normalizeCredentialLabel(input.Label)
	if !ok {
		return ai.ProviderCredential{}, ErrInvalidInput
	}
	apiKey := strings.TrimSpace(input.APIKey)
	if len(apiKey) < providerCredentialMinKeyLength || len(apiKey) > providerCredentialMaxKeyLength || strings.ContainsAny(apiKey, " \t\r\n") {
		return ai.ProviderCredential{}, ErrInvalidInput
	}
	priority := input.Priority
	if priority == 0 {
		priority = providerCredentialDefaultPriority
	}
	if priority < 1 || priority > 1000 {
		return ai.ProviderCredential{}, ErrInvalidInput
	}
	ciphertext, err := s.credentialCipher.Encrypt(string(provider), apiKey)
	if err != nil {
		return ai.ProviderCredential{}, ErrUnavailable
	}
	return s.credentialStore.CreateProviderCredential(ctx, actor.ID, provider, ai.ProviderCredentialWrite{
		Label: label, Ciphertext: ciphertext, Hint: hintForAPIKey(apiKey), Priority: priority, Enabled: true,
	})
}

func (s *Service) UpdateProviderCredential(
	ctx context.Context,
	actor identity.User,
	provider ai.Provider,
	credentialID string,
	patch ProviderCredentialPatch,
) (ai.ProviderCredential, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return ai.ProviderCredential{}, ErrForbidden
	}
	if !credentialCapableProvider(provider) || s.credentialStore == nil || !validCredentialID(credentialID) {
		return ai.ProviderCredential{}, ErrInvalidInput
	}
	label, ok := normalizeCredentialLabel(patch.Label)
	if !ok || patch.Priority < 1 || patch.Priority > 1000 {
		return ai.ProviderCredential{}, ErrInvalidInput
	}
	return s.credentialStore.UpdateProviderCredential(ctx, actor.ID, provider, credentialID, ai.ProviderCredentialUpdate{
		Label: label, Priority: patch.Priority, Enabled: patch.Enabled, ResetFailures: patch.ResetFailures,
		ExpectedUpdatedAt: patch.ExpectedUpdatedAt,
	})
}

func (s *Service) DeleteProviderCredential(
	ctx context.Context,
	actor identity.User,
	provider ai.Provider,
	credentialID string,
) error {
	if !actor.HasRole(identity.RoleAdmin) {
		return ErrForbidden
	}
	if !credentialCapableProvider(provider) || s.credentialStore == nil || !validCredentialID(credentialID) {
		return ErrInvalidInput
	}
	return s.credentialStore.DeleteProviderCredential(ctx, actor.ID, provider, credentialID)
}

func (s *Service) providerCredentialStats(ctx context.Context, provider ai.Provider) (total, active int, err error) {
	if s.credentialStore == nil {
		return 0, 0, nil
	}
	rows, err := s.credentialStore.ListProviderCredentials(ctx, provider)
	if err != nil {
		return 0, 0, err
	}
	for _, row := range rows {
		total++
		if row.Enabled {
			active++
		}
	}
	return total, active, nil
}

// providerConfigured keeps the pre-existing "secretConfigured" meaning (env or
// at least one enabled admin-managed key with a configured cipher) while
// callers use providerReady to also require a non-cooling key.
func (s *Service) providerConfigured(ctx context.Context, provider ai.Provider) bool {
	if s.providers != nil && s.providers.SecretConfigured(provider) {
		return true
	}
	if s.credentialCipher == nil {
		return false
	}
	_, active, err := s.providerCredentialStats(ctx, provider)
	return err == nil && active > 0
}

func (s *Service) providerReady(ctx context.Context, provider ai.Provider, now time.Time) bool {
	if s.providers != nil && s.providers.SecretConfigured(provider) {
		return true
	}
	if s.credentialStore == nil || s.credentialCipher == nil {
		return false
	}
	rows, err := s.credentialStore.ListProviderCredentials(ctx, provider)
	if err != nil {
		return false
	}
	for _, row := range rows {
		if row.Enabled && (row.CooldownUntil == nil || !row.CooldownUntil.After(now)) {
			return true
		}
	}
	return false
}

type providerCredentialAttempt struct {
	ID     string
	Label  string
	Secret string
}

func (s *Service) activeProviderCredentialAttempts(ctx context.Context, provider ai.Provider, now time.Time) ([]providerCredentialAttempt, error) {
	if s.credentialStore == nil || s.credentialCipher == nil {
		return nil, nil
	}
	rows, err := s.credentialStore.ListProviderCredentials(ctx, provider)
	if err != nil {
		return nil, err
	}
	attempts := make([]providerCredentialAttempt, 0, len(rows))
	for _, row := range rows {
		if !row.Enabled || (row.CooldownUntil != nil && row.CooldownUntil.After(now)) {
			continue
		}
		secret, decryptErr := s.credentialCipher.Decrypt(string(provider), row.SecretCiphertext)
		if decryptErr != nil {
			cooldown := now.Add(providerCredentialDecryptCooldown)
			failCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
			_ = s.credentialStore.RecordProviderCredentialFailure(failCtx, row.ID, "credential_decrypt_failed", &cooldown, now)
			cancel()
			continue
		}
		attempts = append(attempts, providerCredentialAttempt{ID: row.ID, Label: row.Label, Secret: secret})
	}
	return attempts, nil
}

// callProviderWithCredentials keeps the existing provider interface intact:
// when a provider has admin-managed keys, each enabled non-cooling key is tried
// in priority order against the same canonical provider setting. Quota and auth
// failures put that individual key in cooldown; other failures only count.
func (s *Service) callProviderWithCredentials(
	ctx context.Context,
	setting ai.ProviderSetting,
	prompt string,
	media *ai.ChatImageData,
	multimodal bool,
	jsonResponse bool,
) (ai.ProviderCallResult, error) {
	now := s.now().UTC()
	attempts, err := s.activeProviderCredentialAttempts(ctx, setting.Provider, now)
	if err != nil {
		return ai.ProviderCallResult{}, err
	}
	if len(attempts) == 0 {
		if s.providers == nil || !s.providers.SecretConfigured(setting.Provider) {
			return ai.ProviderCallResult{}, errors.New("provider_not_configured")
		}
		if multimodal {
			return s.providers.CallMultimodal(ctx, setting, prompt, media, jsonResponse)
		}
		return s.providers.Call(ctx, setting, prompt)
	}
	var lastErr error
	for _, attempt := range attempts {
		candidate := setting
		candidate.CredentialID = attempt.ID
		candidate.CredentialSecret = attempt.Secret
		var result ai.ProviderCallResult
		if multimodal {
			result, lastErr = s.providers.CallMultimodal(ctx, candidate, prompt, media, jsonResponse)
		} else {
			result, lastErr = s.providers.Call(ctx, candidate, prompt)
		}
		callNow := s.now().UTC()
		successCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		if lastErr == nil {
			_ = s.credentialStore.RecordProviderCredentialSuccess(successCtx, attempt.ID, callNow)
			cancel()
			return result, nil
		}
		_ = s.credentialStore.RecordProviderCredentialFailure(successCtx, attempt.ID, errorCategory(lastErr), credentialCooldown(lastErr, callNow), callNow)
		cancel()
		if ctx.Err() != nil {
			break
		}
	}
	if lastErr == nil {
		lastErr = errors.New("provider_credential_attempts_unavailable")
	}
	return ai.ProviderCallResult{}, lastErr
}
