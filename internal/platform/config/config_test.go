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

func TestLoadResolvesCookieSecureAndRefusesExplicitFalseOnPublicHTTPS(t *testing.T) {
	cases := []struct {
		name, appEnv, origin, provider, raw string
		wantSecure, wantErr                 bool
	}{
		{"local development HTTP", "development", "http://localhost:5173", "", "", false, false},
		{"staging HTTPS", "staging", "https://almeaago.vercel.app", "", "", true, false},
		{"production HTTPS", "production", "https://almeaago.vercel.app", "", "", true, false},
		{"deployment provider forces secure", "development", "http://localhost:5173", "render", "", true, false},
		{"local explicit true", "development", "http://localhost:5173", "", "true", true, false},
		{"local explicit false allowed", "development", "http://localhost:5173", "", "false", false, false},
		{"staging refuses explicit false", "staging", "https://almeaago.vercel.app", "", "false", false, true},
		{"production refuses explicit false", "production", "https://almeaago.vercel.app", "", "false", false, true},
		{"staging HTTP still refuses explicit false", "staging", "http://localhost:5173", "", "false", false, true},
		{"HTTPS origin refuses explicit false", "development", "https://almeaago.vercel.app", "", "false", false, true},
		{"invalid boolean", "development", "http://localhost:5173", "", "sometimes", false, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			baseEnv(t)
			t.Setenv("APP_ENV", tc.appEnv)
			t.Setenv("WEB_ORIGIN", tc.origin)
			t.Setenv("DEPLOYMENT_PROVIDER", tc.provider)
			t.Setenv("COOKIE_SECURE", tc.raw)
			cfg, err := Load()
			if tc.wantErr {
				if err == nil {
					t.Fatal("expected invalid/public cookie configuration to be refused")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if cfg.CookieSecure != tc.wantSecure {
				t.Fatalf("CookieSecure = %v, want %v", cfg.CookieSecure, tc.wantSecure)
			}
		})
	}
}

func TestLoadParsesTrustedProxyPolicyAndRejectsInvalidConfiguration(t *testing.T) {
	baseEnv(t)
	t.Setenv("APP_ENV", "development")
	t.Setenv("WEB_ORIGIN", "http://localhost:5173")
	t.Setenv("DEPLOYMENT_PROVIDER", "")
	t.Setenv("COOKIE_SECURE", "")
	t.Setenv("TRUSTED_PROXY_CIDRS", "10.0.0.0/8, 203.0.113.5")
	t.Setenv("TRUSTED_PROXY_HOPS", "2")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.ProxyPolicy.CIDRs) != 2 || cfg.ProxyPolicy.Hops != 2 {
		t.Fatalf("unexpected proxy policy: %+v", cfg.ProxyPolicy)
	}
	t.Setenv("TRUSTED_PROXY_CIDRS", "bad-cidr")
	if _, err := Load(); err == nil {
		t.Fatal("invalid CIDR must fail closed at startup")
	}
	t.Setenv("TRUSTED_PROXY_CIDRS", "")
	t.Setenv("TRUSTED_PROXY_HOPS", "9")
	if _, err := Load(); err == nil {
		t.Fatal("out-of-range proxy hops must fail at startup")
	}
}

func TestLoadValidatesProviderChainBudget(t *testing.T) {
	baseEnv(t)
	t.Setenv("APP_ENV", "development")
	t.Setenv("WEB_ORIGIN", "http://localhost:5173")
	t.Setenv("DEPLOYMENT_PROVIDER", "")
	t.Setenv("COOKIE_SECURE", "")
	t.Setenv("AI_PROVIDER_CHAIN_TIMEOUT_MS", "")
	cfg, err := Load()
	if err != nil || cfg.AIProviderChainTimeoutMS != 24000 {
		t.Fatalf("default chain budget: got %d, err %v", cfg.AIProviderChainTimeoutMS, err)
	}
	t.Setenv("AI_PROVIDER_CHAIN_TIMEOUT_MS", "29001")
	if _, err := Load(); err == nil {
		t.Fatal("chain budget at/above WriteTimeout must be rejected")
	}
	t.Setenv("AI_PROVIDER_CHAIN_TIMEOUT_MS", "29000")
	if cfg, err = Load(); err != nil || cfg.AIProviderChainTimeoutMS != 29000 {
		t.Fatalf("valid chain budget: got %d, err %v", cfg.AIProviderChainTimeoutMS, err)
	}
}

func TestLoadGoalCoverageShadowIsExplicitlyOptIn(t *testing.T) {
	baseEnv(t)
	t.Setenv("GOAL_COVERAGE_SHADOW_ENABLED", "")
	cfg, err := Load()
	if err != nil || cfg.GoalCoverageShadowEnabled {
		t.Fatalf("default goal coverage shadow must be off: %v", err)
	}
	t.Setenv("GOAL_COVERAGE_SHADOW_ENABLED", "true")
	cfg, err = Load()
	if err != nil || !cfg.GoalCoverageShadowEnabled {
		t.Fatalf("explicit shadow configuration was not loaded: %v", err)
	}
	t.Setenv("GOAL_COVERAGE_SHADOW_ENABLED", "enabled?")
	if _, err = Load(); err == nil {
		t.Fatal("misspelled shadow settings must fail closed")
	}
}

func TestEmailConfiguredFailClosed(t *testing.T) {
	base := Config{Environment: "production", WebOrigin: "https://almeaa.example", EmailProvider: "http",
		EmailWebhookURL: "https://hooks.example/mail", EmailWebhookToken: "secret"}
	if !base.EmailConfigured() {
		t.Fatal("https webhook + token + https origin should be configured")
	}
	for name, mutate := range map[string]func(*Config){
		"http webhook":   func(c *Config) { c.EmailWebhookURL = "http://hooks.example/mail" },
		"missing token":  func(c *Config) { c.EmailWebhookToken = "" },
		"localhost prod": func(c *Config) { c.WebOrigin = "http://localhost:5173" },
		"http origin":    func(c *Config) { c.WebOrigin = "http://almeaa.example" },
		"garbage origin": func(c *Config) { c.WebOrigin = "not a url" },
		"console":        func(c *Config) { c.EmailProvider = "console" },
	} {
		cfg := base
		mutate(&cfg)
		if cfg.EmailConfigured() {
			t.Fatalf("%s must not be configured", name)
		}
	}
	dev := base
	dev.Environment, dev.WebOrigin = "development", "http://localhost:5173"
	if !dev.EmailConfigured() {
		t.Fatal("localhost http origin is allowed in development")
	}
}

func TestLoadDevOnlyGuards(t *testing.T) {
	baseEnv(t)
	t.Setenv("APP_ENV", "production")
	t.Setenv("DEV_AUTH_ENABLED", "true")
	if _, err := Load(); err == nil {
		t.Fatal("dev auth must be refused in production")
	}
	t.Setenv("DEV_AUTH_ENABLED", "false")
	t.Setenv("MEDIA_STORAGE_PROVIDER", "local")
	if _, err := Load(); err == nil {
		t.Fatal("local media must be refused in production")
	}
	t.Setenv("APP_ENV", "development")
	t.Setenv("DEV_AUTH_ENABLED", "true")
	t.Setenv("MEDIA_LOCAL_SECRET", "local-dev-secret-16+")
	cfg, err := Load()
	if err != nil || !cfg.DevAuthEnabled || cfg.MediaStorageProvider != "local" || cfg.MediaLocalDir == "" {
		t.Fatalf("dev guards should allow local development: %+v %v", cfg, err)
	}
}
