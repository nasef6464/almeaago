package rewardshttp

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestOpenAPIRewardsContractParity(t *testing.T) {
	specBytes, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "api", "openapi", "openapi.yaml"))
	if err != nil {
		t.Fatalf("read openapi.yaml: %v", err)
	}
	spec := string(specBytes)

	r, ok := New(nil, nil).(chi.Routes)
	if !ok {
		t.Fatalf("expected chi.Routes from rewardshttp.New")
	}
	checked := 0
	if err := chi.Walk(r, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		fullPath := "  /api/v1/rewards" + route + ":"
		idx := strings.Index(spec, fullPath)
		if idx < 0 {
			t.Fatalf("missing OpenAPI path %q for method %s", "/api/v1/rewards"+route, method)
		}
		block := spec[idx:]
		if nextPath := strings.Index(block[len(fullPath):], "\n  /api/v1/"); nextPath >= 0 {
			block = block[:len(fullPath)+nextPath]
		}
		methodKey := "\n    " + strings.ToLower(method) + ":"
		if !strings.Contains(block, methodKey) {
			t.Fatalf("missing method %s under OpenAPI path %q", method, "/api/v1/rewards"+route)
		}
		checked++
		return nil
	}); err != nil {
		t.Fatalf("chi.Walk: %v", err)
	}
	if checked != 10 {
		t.Fatalf("expected 10 mounted rewards operations in OpenAPI parity check, got %d", checked)
	}
}
