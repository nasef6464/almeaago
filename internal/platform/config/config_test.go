package config

import "testing"

func baseEnv(t *testing.T) {
	t.Helper()
	t.Setenv("DATABASE_URL", "postgres://test")
	t.Setenv("REDIS_URL", "redis://test")
	t.Setenv("CLASSROOM_PIN_SECRET", "test-secret")
	t.Setenv("OLLAMA_BASE_URL", "")
	t.Setenv("LMSTUDIO_BASE_URL", "")
}

func TestLoadDoesNotInferLocalAIProviderFromDefaults(t *testing.T) {
	baseEnv(t)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.OllamaBaseURL != "" || cfg.LMStudioBaseURL != "" {
		t.Fatalf("local AI runtimes must require explicit endpoints: ollama=%q lmstudio=%q", cfg.OllamaBaseURL, cfg.LMStudioBaseURL)
	}
	if cfg.AIGlobalDailyLimit != 800 || cfg.AIUserDailyLimit != 80 {
		t.Fatalf("unexpected AI budget defaults global=%d user=%d", cfg.AIGlobalDailyLimit, cfg.AIUserDailyLimit)
	}
}

func TestLoadValidatesAIDailyBudgets(t *testing.T) {
	baseEnv(t)
	t.Setenv("AI_DAILY_LIMIT", "1200")
	t.Setenv("AI_PER_USER_DAILY_LIMIT", "120")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.AIGlobalDailyLimit != 1200 || cfg.AIUserDailyLimit != 120 {
		t.Fatalf("unexpected parsed limits %#v", cfg)
	}

	t.Setenv("AI_PER_USER_DAILY_LIMIT", "0")
	if _, err = Load(); err == nil {
		t.Fatal("expected invalid per-user budget to fail closed")
	}
}

func TestLoadDefaultsToR2AndRequiresExplicitValidCloudinaryChoice(t *testing.T) {
	baseEnv(t)
	t.Setenv("MEDIA_STORAGE_PROVIDER", "")
	cfg, err := Load()
	if err != nil || cfg.MediaStorageProvider != "r2" {
		t.Fatalf("default media provider must stay r2: %+v %v", cfg, err)
	}
	t.Setenv("MEDIA_STORAGE_PROVIDER", "cloudinary")
	t.Setenv("CLOUDINARY_CLOUD_NAME", "staging")
	t.Setenv("CLOUDINARY_API_KEY", "public-key")
	t.Setenv("CLOUDINARY_API_SECRET", "test-secret")
	cfg, err = Load()
	if err != nil || cfg.MediaStorageProvider != "cloudinary" || cfg.CloudinaryCloudName != "staging" || cfg.CloudinaryAPISecret != "test-secret" {
		t.Fatal("explicit Cloudinary configuration was not loaded")
	}
	t.Setenv("MEDIA_STORAGE_PROVIDER", "not-a-provider")
	if _, err := Load(); err == nil {
		t.Fatal("unknown media provider must fail closed")
	}
}

func TestLoadFailsClosedWithoutRealEmailProviderInHostedEnvironments(t *testing.T) {
	for _, env := range []string{"production", "staging"} {
		t.Run(env+" missing", func(t *testing.T) {
			baseEnv(t)
			t.Setenv("APP_ENV", env)
			t.Setenv("WEB_ORIGIN", "https://app.example.com")
			t.Setenv("EMAIL_PROVIDER", "")
			if _, err := Load(); err == nil {
				t.Fatal("hosted environment without email provider must fail at startup")
			}
		})
		t.Run(env+" console", func(t *testing.T) {
			baseEnv(t)
			t.Setenv("APP_ENV", env)
			t.Setenv("WEB_ORIGIN", "https://app.example.com")
			t.Setenv("EMAIL_PROVIDER", "console")
			if _, err := Load(); err == nil {
				t.Fatal("console email must not pass as production delivery")
			}
		})
	}
}

func TestLoadValidatesEmailProviderSettings(t *testing.T) {
	baseEnv(t)
	t.Setenv("APP_ENV", "production")
	t.Setenv("WEB_ORIGIN", "https://app.example.com")
	t.Setenv("EMAIL_PROVIDER", "resend")
	t.Setenv("EMAIL_FROM", "ALMEAA <no-reply@example.com>")
	t.Setenv("RESEND_API_KEY", "")
	if _, err := Load(); err == nil {
		t.Fatal("resend without key must fail")
	}
	t.Setenv("RESEND_API_KEY", "test-key")
	cfg, err := Load()
	if err != nil || cfg.EmailProvider != "resend" {
		t.Fatalf("valid resend config rejected: %+v %v", cfg, err)
	}

	t.Setenv("EMAIL_PROVIDER", "http")
	t.Setenv("EMAIL_WEBHOOK_URL", "http://mail.example.com/send")
	t.Setenv("EMAIL_WEBHOOK_TOKEN", "test-token")
	if _, err := Load(); err == nil {
		t.Fatal("production email webhook must require https")
	}
	t.Setenv("EMAIL_WEBHOOK_URL", "https://mail.example.com/send")
	if _, err := Load(); err != nil {
		t.Fatalf("valid http email config rejected: %v", err)
	}

	t.Setenv("WEB_ORIGIN", "http://app.example.com")
	if _, err := Load(); err == nil {
		t.Fatal("production reset links must require https web origin")
	}
}
