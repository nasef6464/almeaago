package application

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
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
	RequestID string
	Label     string
	APIKey    string
	Priority  int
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
	ClaimProviderCredential(context.Context, string, ai.Provider, time.Time, time.Time) (ai.ProviderCredential, error)
	RecordProviderCredentialSuccess(context.Context, string, time.Time, time.Time) error
	RecordProviderCredentialFailure(context.Context, string, string, *time.Time, time.Time, time.Time) error
}

type CredentialCipher interface {
	Encrypt(provider, plaintext string) (string, error)
	Decrypt(provider, ciphertext string) (string, error)
	Fingerprint(payload string) string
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
	category := credentialErrorCode(err)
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
	if !ok || !validCredentialID(input.RequestID) {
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
	payload, _ := json.Marshal([]any{actor.ID, provider, strings.ToLower(input.RequestID), label, apiKey, priority})
	return s.credentialStore.CreateProviderCredential(ctx, actor.ID, provider, ai.ProviderCredentialWrite{
		RequestID: strings.ToLower(input.RequestID), Fingerprint: s.credentialCipher.Fingerprint(string(payload)),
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
	if !ok || patch.Priority < 1 || patch.Priority > 1000 || patch.ExpectedUpdatedAt == nil {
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
	if s.credentialStore != nil && s.credentialCipher != nil {
		total, active, err := s.providerCredentialStats(ctx, provider)
		if err != nil {
			return false
		}
		if total > 0 {
			return active > 0
		}
	}
	return s.providers != nil && s.providers.SecretConfigured(provider)
}

func (s *Service) providerReady(ctx context.Context, provider ai.Provider, now time.Time) bool {
	if s.credentialStore != nil && s.credentialCipher != nil {
		rows, err := s.credentialStore.ListProviderCredentials(ctx, provider)
		if err != nil {
			return false
		}
		if len(rows) > 0 {
			for _, row := range rows {
				if row.Enabled && (row.CooldownUntil == nil || !row.CooldownUntil.After(now)) {
					return true
				}
			}
			return false
		}
	}
	return s.providers != nil && s.providers.SecretConfigured(provider)
}

// errProviderCredentialAttemptsUnavailable marks ordinary overlap: another
// dispatcher already holds every claim, so the provider itself was never
// called. That is retryable contention, not a provider failure. Classify it by
// identity (errors.Is), never by message text, so a provider error that happens
// to carry the same words is still treated as a real provider failure.
var errProviderCredentialAttemptsUnavailable = errors.New("provider_credential_attempts_unavailable")

// credentialAttemptsUnavailable reports that the provider was never called
// because every managed credential claim was busy.
func credentialAttemptsUnavailable(err error) bool {
	return errors.Is(err, errProviderCredentialAttemptsUnavailable)
}

// Only explicit rejection before accepted generation permits rotation.
func credentialErrorCode(err error) string {
	if err == nil {
		return ""
	}
	switch err.Error() {
	case "provider_http_429", "provider_http_401", "provider_http_403", "provider_timeout", "provider_network_error", "provider_invalid_json", "provider_not_configured", "provider_empty_response":
		return err.Error()
	}
	return "provider_call_failed"
}

func safeProviderRetry(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, errProviderCredentialAttemptsUnavailable) {
		return true
	}
	switch err.Error() {
	case "provider_http_429", "provider_http_401", "provider_http_403", "provider_not_configured":
		return true
	default:
		return false
	}
}

// Re-read each credential at the dispatch boundary, then fence outcomes against
// a newer claim/admin change. A disable cannot cancel an already-dispatched call.
func (s *Service) callProviderWithCredentials(ctx context.Context, setting ai.ProviderSetting, prompt string, media *ai.ChatImageData, multimodal, jsonResponse bool, onDispatch ...func()) (ai.ProviderCallResult, error) {
	call := func(callCtx context.Context, candidate ai.ProviderSetting) (ai.ProviderCallResult, error) {
		if len(onDispatch) > 0 && onDispatch[0] != nil {
			onDispatch[0]()
		}
		if multimodal {
			return s.providers.CallMultimodal(callCtx, candidate, prompt, media, jsonResponse)
		}
		return s.providers.Call(callCtx, candidate, prompt)
	}
	if s.providers == nil {
		return ai.ProviderCallResult{}, errors.New("provider_not_configured")
	}
	if s.credentialStore == nil || s.credentialCipher == nil {
		if !s.providers.SecretConfigured(setting.Provider) {
			return ai.ProviderCallResult{}, errors.New("provider_not_configured")
		}
		return call(ctx, setting)
	}
	rows, err := s.credentialStore.ListProviderCredentials(ctx, setting.Provider)
	if err != nil {
		return ai.ProviderCallResult{}, err
	}
	// An explicitly managed key ring does not silently fall back to env secrets.
	if len(rows) == 0 {
		if !s.providers.SecretConfigured(setting.Provider) {
			return ai.ProviderCallResult{}, errors.New("provider_not_configured")
		}
		return call(ctx, setting)
	}
	lastErr := errProviderCredentialAttemptsUnavailable
	attempts := 0
	for _, initial := range rows {
		if ctx.Err() != nil {
			return ai.ProviderCallResult{}, ctx.Err()
		}
		if attempts >= 3 {
			break
		}
		now := s.now().UTC()
		fresh, readErr := s.credentialStore.ListProviderCredentials(ctx, setting.Provider)
		if readErr != nil {
			return ai.ProviderCallResult{}, readErr
		}
		var row ai.ProviderCredential
		for _, item := range fresh {
			if item.ID == initial.ID {
				row = item
				break
			}
		}
		if row.ID == "" || !row.Enabled || (row.CooldownUntil != nil && row.CooldownUntil.After(now)) {
			continue
		}
		// Bound claim+decrypt+call time before acquiring the DB lease (60s).
		// A delayed DB reply cannot initiate a dispatch after this deadline.
		dispatchCtx, dispatchCancel := context.WithTimeout(ctx, 30*time.Second)
		claimed, claimErr := s.credentialStore.ClaimProviderCredential(dispatchCtx, row.ID, setting.Provider, row.UpdatedAt, now)
		if errors.Is(claimErr, ErrNotFound) || errors.Is(claimErr, ErrConflict) {
			dispatchCancel()
			continue
		}
		if claimErr != nil {
			dispatchCancel()
			return ai.ProviderCallResult{}, claimErr
		}
		secret, decryptErr := s.credentialCipher.Decrypt(string(setting.Provider), claimed.SecretCiphertext)
		if decryptErr != nil {
			dispatchCancel()
			cooldown := now.Add(providerCredentialDecryptCooldown)
			recordCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
			_ = s.credentialStore.RecordProviderCredentialFailure(recordCtx, row.ID, "credential_decrypt_failed", &cooldown, now, claimed.UpdatedAt)
			cancel()
			continue
		}
		candidate := setting
		candidate.CredentialID = row.ID
		candidate.CredentialSecret = secret
		attempts++
		var result ai.ProviderCallResult
		callErr := dispatchCtx.Err()
		if callErr == nil {
			result, callErr = call(dispatchCtx, candidate)
		}
		dispatchCancel()
		callNow := s.now().UTC()
		recordCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		if callErr == nil {
			_ = s.credentialStore.RecordProviderCredentialSuccess(recordCtx, row.ID, callNow, claimed.UpdatedAt)
			cancel()
			return result, nil
		}
		_ = s.credentialStore.RecordProviderCredentialFailure(recordCtx, row.ID, credentialErrorCode(callErr), credentialCooldown(callErr, callNow), callNow, claimed.UpdatedAt)
		cancel()
		lastErr = callErr
		if !safeProviderRetry(callErr) || ctx.Err() != nil {
			return ai.ProviderCallResult{}, callErr
		}
	}
	if errors.Is(lastErr, errProviderCredentialAttemptsUnavailable) {
		return ai.ProviderCallResult{}, fmt.Errorf("credential_claims_busy: %w", lastErr)
	}
	return ai.ProviderCallResult{}, lastErr
}
