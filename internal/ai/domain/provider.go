package domain

import "time"

type Provider string

const (
	ProviderGemini     Provider = "gemini"
	ProviderOpenRouter Provider = "openrouter"
	ProviderQwen       Provider = "qwen"
	ProviderDeepSeek   Provider = "deepseek"
	ProviderOpenAI     Provider = "openai"
	ProviderOllama     Provider = "ollama"
	ProviderLMStudio   Provider = "lmstudio"
	ProviderNone       Provider = "none"
)

func ValidProvider(provider Provider) bool {
	switch provider {
	case ProviderGemini, ProviderOpenRouter, ProviderQwen, ProviderDeepSeek, ProviderOpenAI, ProviderOllama, ProviderLMStudio:
		return true
	default:
		return false
	}
}

type ProviderSetting struct {
	Provider              Provider
	Enabled               bool
	Model                 string
	BaseURL               string
	Priority              int
	MaxOutputTokens       int
	Revision              int
	SecretConfigured      bool
	CredentialCount       int
	ActiveCredentialCount int
	CredentialID          string
	CredentialSecret      string `json:"-"`
	CreatedAt             time.Time
	UpdatedAt             time.Time
	Health                ProviderHealth
}

type ProviderHealth struct {
	Provider            Provider
	ConsecutiveFailures int
	OpenUntil           *time.Time
	LastError           string
	LastSuccessAt       *time.Time
	LastFailureAt       *time.Time
	UpdatedAt           time.Time
}

type ProviderSettingWrite struct {
	Enabled          bool
	Model            string
	BaseURL          string
	Priority         int
	MaxOutputTokens  int
	ExpectedRevision int
}

type ProviderUsage struct {
	InputTokens  int
	OutputTokens int
	TotalTokens  int
	CachedTokens int
	Estimated    bool
}

type ProviderResponse struct {
	Text     string
	Provider Provider
	Model    string
	Usage    ProviderUsage
}

type ProviderAttempt struct {
	Provider        Provider
	Model           string
	Prompt          string
	MaxOutputTokens int
}

type ProviderCallResult struct {
	Text  string
	Usage ProviderUsage
	Model string
}

// ProviderCredential is a server-managed API key for a remote provider.
// SecretCiphertext is never exposed by HTTP presenters; it is decrypted only
// inside the application service when trying a provider call.
type ProviderCredential struct {
	ID               string
	Provider         Provider
	Label            string
	KeyHint          string
	SecretCiphertext string `json:"-"`
	Priority         int
	Enabled          bool
	FailureCount     int
	LastError        string
	CooldownUntil    *time.Time
	LastUsedAt       *time.Time
	LastSuccessAt    *time.Time
	LastFailureAt    *time.Time
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

type ProviderCredentialWrite struct {
	RequestID   string
	Fingerprint string `json:"-"`
	Label       string
	Ciphertext  string `json:"-"`
	Hint        string
	Priority    int
	Enabled     bool
}

type ProviderCredentialUpdate struct {
	Label             string
	Priority          int
	Enabled           bool
	ResetFailures     bool
	ExpectedUpdatedAt *time.Time
}

// Transient fields used for one provider attempt; never serialized by handlers.
type ProviderAttemptCredential struct {
	ID     string
	Label  string
	Secret string `json:"-"`
}
