package provider

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

func TestClientPrefersCredentialSecretOverEnv(t *testing.T) {
	t.Run("gemini uses x-goog-api-key header without env key or query leak", func(t *testing.T) {
		var gotKey, gotQuery string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotKey = r.Header.Get("x-goog-api-key")
			gotQuery = r.URL.RawQuery
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"candidates":[{"content":{"parts":[{"text":"OK"}]}}]}`))
		}))
		defer srv.Close()

		client := New(Config{})
		client.allowCredentialLoopbackForTest = true
		res, err := client.Call(context.Background(), ai.ProviderSetting{
			Provider:         ai.ProviderGemini,
			Model:            "gemini-3.1-flash-lite",
			BaseURL:          srv.URL,
			MaxOutputTokens:  64,
			CredentialSecret: "ring-gemini-secret-7777",
		}, "ping")
		if err != nil {
			t.Fatal(err)
		}
		if res.Text != "OK" || gotKey != "ring-gemini-secret-7777" || gotQuery != "" {
			t.Fatalf("unexpected text=%q key=%q query=%q", res.Text, gotKey, gotQuery)
		}
	})

	t.Run("openai-compatible uses override secret without env key and redacts errors", func(t *testing.T) {
		var gotAuth string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotAuth = r.Header.Get("Authorization")
			w.WriteHeader(http.StatusTooManyRequests)
		}))
		defer srv.Close()

		client := New(Config{})
		client.allowCredentialLoopbackForTest = true
		_, err := client.Call(context.Background(), ai.ProviderSetting{
			Provider:         ai.ProviderOpenAI,
			Model:            "gpt-4o-mini",
			BaseURL:          srv.URL,
			MaxOutputTokens:  64,
			CredentialSecret: "ring-openai-secret-8888",
		}, "ping")
		if err == nil || err.Error() != "provider_http_429" {
			t.Fatalf("expected provider_http_429, got %v", err)
		}
		if gotAuth != "Bearer ring-openai-secret-8888" {
			t.Fatalf("unexpected authorization header: %q", gotAuth)
		}
		if strings.Contains(err.Error(), "ring-openai-secret-8888") {
			t.Fatalf("error leaked secret: %v", err)
		}
	})
}

func TestCredentialProductionLoopbackRejected(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Fatal("secret dispatched to loopback") }))
	defer srv.Close()
	c := New(Config{})
	_, err := c.Call(context.Background(), ai.ProviderSetting{Provider: ai.ProviderGemini, BaseURL: srv.URL, CredentialSecret: "synthetic-key", Model: "model"}, "test")
	if err == nil {
		t.Fatal("loopback must reject managed credentials")
	}
}
