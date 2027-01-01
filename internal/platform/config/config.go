package config

import (
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/nasef6464/almeaago/internal/platform/ratelimit"
)

type Config struct {
	Environment string
	HTTPAddr    string
	DatabaseURL string
	RedisURL    string
	WebOrigin   string
	LogLevel    string

	CookieSecure bool
	ProxyPolicy  ratelimit.ProxyPolicy

	OTPPepper           string
	WhatsAppOTPEndpoint string
	WhatsAppOTPToken    string

	GoogleClientID     string
	GoogleClientSecret string
	GoogleRedirectURI  string

	R2AccountID            string
	R2Bucket               string
	R2PrivateBucket        string
	R2PublicBaseURL        string
	R2Endpoint             string
	R2AccessKeyID          string
	R2SecretAccessKey      string
	MediaStorageProvider   string
	CloudinaryCloudName    string
	CloudinaryAPIKey       string
	CloudinaryAPISecret    string
	MediaMaxUploadBytes    int64
	MediaPresignTTLSeconds int
	MediaLocalDir          string
	MediaLocalBaseURL      string
	MediaLocalSecret       string
	DevAuthEnabled         bool

	NotificationWorkerBatch       int
	NotificationWorkerPollSeconds int
	EmailProvider                 string
	EmailFrom                     string
	ResendAPIKey                  string
	EmailWebhookURL               string
	EmailWebhookToken             string
	WhatsAppProvider              string
	WhatsAppAccessToken           string
	WhatsAppPhoneNumberID         string
	WhatsAppWebhookURL            string
	WhatsAppWebhookToken          string

	ClassroomPINSecret        string
	GoalCoverageShadowEnabled bool
	FormulaApprovalWorkerPath string

	AIRequestTimeoutMS                 int
	AIProviderChainTimeoutMS           int
	AIQuestionAssistantCacheMinutes    int
	AIQuestionAssistantPerMinute       int
	AIQuestionAssistantMaxOutputTokens int
	AIInteractionRetentionDays         int
	AIGlobalDailyLimit                 int
	AIUserDailyLimit                   int

	AIKeyEncryptionKey string
	GeminiAPIKey       string
	OpenRouterAPIKey   string
	QwenAPIKey         string
	DeepSeekAPIKey     string
	OpenAIAPIKey       string
	OllamaBaseURL      string
	OllamaModel        string
	LMStudioBaseURL    string
	LMStudioModel      string
}

func Load() (Config, error) {
	cfg := Config{
		Environment: value("APP_ENV", "development"),
		HTTPAddr:    value("HTTP_ADDR", ":8080"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
		RedisURL:    os.Getenv("REDIS_URL"),
		WebOrigin:   value("WEB_ORIGIN", "http://localhost:5173"),
		LogLevel:    value("LOG_LEVEL", "info"),

		OTPPepper:           os.Getenv("AUTH_OTP_PEPPER"),
		WhatsAppOTPEndpoint: os.Getenv("WHATSAPP_OTP_ENDPOINT"),
		WhatsAppOTPToken:    os.Getenv("WHATSAPP_OTP_TOKEN"),

		GoogleClientID:     os.Getenv("GOOGLE_CLIENT_ID"),
		GoogleClientSecret: os.Getenv("GOOGLE_CLIENT_SECRET"),
		GoogleRedirectURI:  os.Getenv("GOOGLE_REDIRECT_URI"),

		R2AccountID:          os.Getenv("R2_ACCOUNT_ID"),
		R2Bucket:             os.Getenv("R2_BUCKET"),
		R2PrivateBucket:      os.Getenv("R2_PRIVATE_BUCKET"),
		R2PublicBaseURL:      os.Getenv("R2_PUBLIC_BASE_URL"),
		R2Endpoint:           os.Getenv("R2_ENDPOINT"),
		R2AccessKeyID:        os.Getenv("R2_ACCESS_KEY_ID"),
		R2SecretAccessKey:    os.Getenv("R2_SECRET_ACCESS_KEY"),
		MediaStorageProvider: strings.ToLower(value("MEDIA_STORAGE_PROVIDER", "r2")),
		MediaLocalDir:        strings.TrimSpace(os.Getenv("MEDIA_LOCAL_DIR")),
		MediaLocalBaseURL:    strings.TrimRight(strings.TrimSpace(os.Getenv("MEDIA_LOCAL_BASE_URL")), "/"),
		MediaLocalSecret:     os.Getenv("MEDIA_LOCAL_SECRET"),
		CloudinaryCloudName:  os.Getenv("CLOUDINARY_CLOUD_NAME"),
		CloudinaryAPIKey:     os.Getenv("CLOUDINARY_API_KEY"),
		CloudinaryAPISecret:  os.Getenv("CLOUDINARY_API_SECRET"),

		EmailProvider:         os.Getenv("EMAIL_PROVIDER"),
		EmailFrom:             os.Getenv("EMAIL_FROM"),
		ResendAPIKey:          os.Getenv("RESEND_API_KEY"),
		EmailWebhookURL:       os.Getenv("EMAIL_WEBHOOK_URL"),
		EmailWebhookToken:     os.Getenv("EMAIL_WEBHOOK_TOKEN"),
		WhatsAppProvider:      os.Getenv("WHATSAPP_PROVIDER"),
		WhatsAppAccessToken:   os.Getenv("WHATSAPP_ACCESS_TOKEN"),
		WhatsAppPhoneNumberID: os.Getenv("WHATSAPP_PHONE_NUMBER_ID"),
		WhatsAppWebhookURL:    os.Getenv("WHATSAPP_WEBHOOK_URL"),
		WhatsAppWebhookToken:  os.Getenv("WHATSAPP_WEBHOOK_TOKEN"),

		ClassroomPINSecret: os.Getenv("CLASSROOM_PIN_SECRET"),

		AIKeyEncryptionKey: strings.TrimSpace(os.Getenv("AI_KEY_ENCRYPTION_KEY")),
		GeminiAPIKey:       os.Getenv("GEMINI_API_KEY"),
		OpenRouterAPIKey:   os.Getenv("OPENROUTER_API_KEY"),
		QwenAPIKey:         os.Getenv("QWEN_API_KEY"),
		DeepSeekAPIKey:     os.Getenv("DEEPSEEK_API_KEY"),
		OpenAIAPIKey:       os.Getenv("OPENAI_API_KEY"),
		OllamaBaseURL:      strings.TrimSpace(os.Getenv("OLLAMA_BASE_URL")),
		OllamaModel:        value("OLLAMA_MODEL", "gemma3:4b"),
		LMStudioBaseURL:    strings.TrimSpace(os.Getenv("LMSTUDIO_BASE_URL")),
		LMStudioModel:      value("LMSTUDIO_MODEL", "local-model"),
	}

	shadowEnabled, err := strconv.ParseBool(value("GOAL_COVERAGE_SHADOW_ENABLED", "false"))
	if err != nil {
		return Config{}, fmt.Errorf("GOAL_COVERAGE_SHADOW_ENABLED must be a boolean")
	}
	cfg.GoalCoverageShadowEnabled = shadowEnabled
	cfg.FormulaApprovalWorkerPath = strings.TrimSpace(os.Getenv("FORMULA_APPROVAL_WORKER_PATH"))
	if cfg.FormulaApprovalWorkerPath != "" && !filepath.IsAbs(cfg.FormulaApprovalWorkerPath) {
		return Config{}, fmt.Errorf("FORMULA_APPROVAL_WORKER_PATH must be absolute")
	}

	if cfg.DatabaseURL == "" {
		return Config{}, fmt.Errorf("DATABASE_URL is required")
	}
	if cfg.RedisURL == "" {
		return Config{}, fmt.Errorf("REDIS_URL is required")
	}
	if cfg.ClassroomPINSecret == "" {
		return Config{}, fmt.Errorf("CLASSROOM_PIN_SECRET is required")
	}
	devAuth, err := strconv.ParseBool(value("DEV_AUTH_ENABLED", "false"))
	if err != nil {
		return Config{}, fmt.Errorf("DEV_AUTH_ENABLED must be a boolean")
	}
	cfg.DevAuthEnabled = devAuth
	localEnv := cfg.Environment == "development" || cfg.Environment == "test" || cfg.Environment == "local"
	if cfg.DevAuthEnabled && !localEnv {
		return Config{}, fmt.Errorf("DEV_AUTH_ENABLED is development/test/local only")
	}
	if cfg.MediaStorageProvider != "r2" && cfg.MediaStorageProvider != "cloudinary" && cfg.MediaStorageProvider != "local" {
		return Config{}, fmt.Errorf("MEDIA_STORAGE_PROVIDER must be r2, cloudinary or local")
	}
	if cfg.MediaStorageProvider == "local" {
		if !localEnv {
			return Config{}, fmt.Errorf("MEDIA_STORAGE_PROVIDER=local is development/test/local only")
		}
		if cfg.MediaLocalDir == "" {
			cfg.MediaLocalDir = ".local-media"
		}
		if len(cfg.MediaLocalSecret) < 16 {
			return Config{}, fmt.Errorf("MEDIA_LOCAL_SECRET (16+ chars) is required for MEDIA_STORAGE_PROVIDER=local")
		}
		if cfg.MediaLocalBaseURL == "" {
			cfg.MediaLocalBaseURL = "http://localhost:8080"
		}
	}
	if cfg.MediaStorageProvider == "cloudinary" &&
		(strings.TrimSpace(cfg.CloudinaryCloudName) == "" || strings.TrimSpace(cfg.CloudinaryAPIKey) == "" || cfg.CloudinaryAPISecret == "") {
		return Config{}, fmt.Errorf("Cloudinary credentials are required for MEDIA_STORAGE_PROVIDER=cloudinary")
	}

	cookieSecure, err := resolveCookieSecure(cfg.Environment, cfg.WebOrigin, os.Getenv("DEPLOYMENT_PROVIDER"), os.Getenv("COOKIE_SECURE"))
	if err != nil {
		return Config{}, err
	}
	cfg.CookieSecure = cookieSecure

	trustedProxyHops, err := intValue("TRUSTED_PROXY_HOPS", 0)
	if err != nil {
		return Config{}, fmt.Errorf("TRUSTED_PROXY_HOPS must be an integer")
	}
	proxyPolicy, err := ratelimit.ParseTrustedProxyPolicy(os.Getenv("TRUSTED_PROXY_CIDRS"), trustedProxyHops)
	if err != nil {
		return Config{}, err
	}
	cfg.ProxyPolicy = proxyPolicy

	maxUpload, err := int64Value("MEDIA_MAX_UPLOAD_BYTES", 15*1024*1024)
	if err != nil || maxUpload <= 0 {
		return Config{}, fmt.Errorf("MEDIA_MAX_UPLOAD_BYTES must be a positive integer")
	}
	presignTTL, err := intValue("R2_PRESIGN_TTL_SECONDS", 900)
	if err != nil || presignTTL < 60 || presignTTL > 3600 {
		return Config{}, fmt.Errorf("R2_PRESIGN_TTL_SECONDS must be between 60 and 3600")
	}
	cfg.MediaMaxUploadBytes = maxUpload
	cfg.MediaPresignTTLSeconds = presignTTL

	notificationBatch, err := intValue("NOTIFICATION_WORKER_BATCH", 25)
	if err != nil || notificationBatch < 1 || notificationBatch > 50 {
		return Config{}, fmt.Errorf("NOTIFICATION_WORKER_BATCH must be between 1 and 50")
	}
	notificationPoll, err := intValue("NOTIFICATION_WORKER_POLL_SECONDS", 5)
	if err != nil || notificationPoll < 1 || notificationPoll > 300 {
		return Config{}, fmt.Errorf("NOTIFICATION_WORKER_POLL_SECONDS must be between 1 and 300")
	}
	cfg.NotificationWorkerBatch = notificationBatch
	cfg.NotificationWorkerPollSeconds = notificationPoll

	aiTimeoutMS, err := intValue("AI_REQUEST_TIMEOUT_MS", 15000)
	if err != nil || aiTimeoutMS < 1000 || aiTimeoutMS > 60000 {
		return Config{}, fmt.Errorf("AI_REQUEST_TIMEOUT_MS must be between 1000 and 60000")
	}
	aiChainTimeoutMS, err := intValue("AI_PROVIDER_CHAIN_TIMEOUT_MS", 24000)
	if err != nil || aiChainTimeoutMS < 1000 || aiChainTimeoutMS > 29000 {
		return Config{}, fmt.Errorf("AI_PROVIDER_CHAIN_TIMEOUT_MS must be between 1000 and 29000")
	}
	aiCacheMinutes, err := intValue("AI_QUESTION_ASSISTANT_CACHE_MINUTES", 30)
	if err != nil || aiCacheMinutes < 1 || aiCacheMinutes > 1440 {
		return Config{}, fmt.Errorf("AI_QUESTION_ASSISTANT_CACHE_MINUTES must be between 1 and 1440")
	}
	aiPerMinute, err := intValue("AI_QUESTION_ASSISTANT_PER_MINUTE", 8)
	if err != nil || aiPerMinute < 1 || aiPerMinute > 60 {
		return Config{}, fmt.Errorf("AI_QUESTION_ASSISTANT_PER_MINUTE must be between 1 and 60")
	}
	aiMaxOutputTokens, err := intValue("AI_QUESTION_ASSISTANT_MAX_OUTPUT_TOKENS", 450)
	if err != nil || aiMaxOutputTokens < 64 || aiMaxOutputTokens > 2000 {
		return Config{}, fmt.Errorf("AI_QUESTION_ASSISTANT_MAX_OUTPUT_TOKENS must be between 64 and 2000")
	}
	aiRetentionDays, err := intValue("AI_INTERACTION_RETENTION_DAYS", 30)
	if err != nil || aiRetentionDays < 1 || aiRetentionDays > 365 {
		return Config{}, fmt.Errorf("AI_INTERACTION_RETENTION_DAYS must be between 1 and 365")
	}
	aiGlobalDailyLimit, err := intValue("AI_DAILY_LIMIT", 800)
	if err != nil || aiGlobalDailyLimit < 1 || aiGlobalDailyLimit > 200000 {
		return Config{}, fmt.Errorf("AI_DAILY_LIMIT must be between 1 and 200000")
	}
	aiUserDailyLimit, err := intValue("AI_PER_USER_DAILY_LIMIT", 80)
	if err != nil || aiUserDailyLimit < 1 || aiUserDailyLimit > 20000 {
		return Config{}, fmt.Errorf("AI_PER_USER_DAILY_LIMIT must be between 1 and 20000")
	}
	cfg.AIRequestTimeoutMS = aiTimeoutMS
	cfg.AIProviderChainTimeoutMS = aiChainTimeoutMS
	cfg.AIQuestionAssistantCacheMinutes = aiCacheMinutes
	cfg.AIQuestionAssistantPerMinute = aiPerMinute
	cfg.AIQuestionAssistantMaxOutputTokens = aiMaxOutputTokens
	cfg.AIInteractionRetentionDays = aiRetentionDays
	cfg.AIGlobalDailyLimit = aiGlobalDailyLimit
	cfg.AIUserDailyLimit = aiUserDailyLimit

	return cfg, nil
}

func (c Config) IsProduction() bool {
	return c.Environment == "production"
}

// resolveCookieSecure defaults to Secure for any non-local deployment. An
// explicit COOKIE_SECURE=false is allowed only for local HTTP development.
func resolveCookieSecure(environment, webOrigin, deploymentProvider, raw string) (bool, error) {
	env := strings.ToLower(strings.TrimSpace(environment))
	origin := strings.ToLower(strings.TrimSpace(webOrigin))
	publicDeployment := env == "production" || env == "staging" || strings.HasPrefix(origin, "https://") || strings.TrimSpace(deploymentProvider) != ""
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "":
		return publicDeployment, nil
	case "1", "true", "yes", "on":
		return true, nil
	case "0", "false", "no", "off":
		if publicDeployment {
			return false, fmt.Errorf("COOKIE_SECURE=false is refused on staging/production, HTTPS origins, or a deployment provider")
		}
		return false, nil
	default:
		return false, fmt.Errorf("COOKIE_SECURE must be true or false")
	}
}

func value(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func int64Value(key string, fallback int64) (int64, error) {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback, nil
	}
	return strconv.ParseInt(raw, 10, 64)
}

func intValue(key string, fallback int) (int, error) {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil {
		return 0, err
	}
	return value, nil
}

// EmailConfigured reports whether a real email provider is fully configured.
// console/empty/unknown providers are not delivery: recovery mail would
// silently vanish, so they must read as unconfigured everywhere.
// EmailConfigured is fail-closed: a recovery token must never travel over
// plain HTTP or to an unauthenticated webhook, and production links must
// point at a real HTTPS origin (not the localhost dev default).
func (c Config) EmailConfigured() bool {
	if !c.emailLinkOriginOK() {
		return false
	}
	switch strings.ToLower(strings.TrimSpace(c.EmailProvider)) {
	case "resend":
		return strings.TrimSpace(c.ResendAPIKey) != "" && strings.TrimSpace(c.EmailFrom) != ""
	case "http":
		webhook, err := url.Parse(strings.TrimSpace(c.EmailWebhookURL))
		return err == nil && webhook.Scheme == "https" && webhook.Host != "" &&
			strings.TrimSpace(c.EmailWebhookToken) != ""
	default:
		return false
	}
}

func (c Config) emailLinkOriginOK() bool {
	primary := strings.TrimSpace(strings.Split(c.WebOrigin, ",")[0])
	origin, err := url.Parse(primary)
	if err != nil || origin.Host == "" {
		return false
	}
	if origin.Scheme == "https" {
		return true
	}
	// Plain HTTP only for local development origins, never production.
	if c.Environment == "production" || c.Environment == "staging" {
		return false
	}
	host := origin.Hostname()
	return origin.Scheme == "http" && (host == "localhost" || host == "127.0.0.1" || host == "::1")
}
