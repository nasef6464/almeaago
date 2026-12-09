package rewardshttp

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

// Rewards operation objects are JSON flow mappings embedded in the YAML spec.
// Decode those objects structurally without adding a new YAML dependency.
func TestOpenAPIRewardsContractParity(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "api", "openapi", "openapi.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	documented := map[string]map[string]any{}
	path := ""
	lines := strings.Split(string(raw), "\n")
	for i, line := range lines {
		if strings.HasPrefix(line, "  /api/v1/") {
			path = strings.TrimSuffix(strings.TrimSpace(line), ":")
		}
		if line == "components:" {
			break
		}
		if !strings.HasPrefix(path, "/api/v1/rewards/") {
			continue
		}
		for _, method := range []string{"get", "post", "put", "patch", "delete", "head", "options", "trace"} {
			prefix := "    " + method + ": "
			if !strings.HasPrefix(line, prefix) {
				continue
			}
			key := strings.ToUpper(method) + " " + path
			if _, exists := documented[key]; exists {
				t.Fatalf("duplicate operation %s", key)
			}
			var operation map[string]any
			if err := json.NewDecoder(strings.NewReader(strings.TrimPrefix(line, prefix) + "\n" + strings.Join(lines[i+1:], "\n"))).Decode(&operation); err != nil {
				t.Fatalf("decode %s: %v", key, err)
			}
			documented[key] = operation
		}
	}
	r, ok := New(nil, nil).(chi.Routes)
	if !ok {
		t.Fatal("expected chi.Routes")
	}
	mounted := map[string]bool{}
	if err := chi.Walk(r, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		key := method + " /api/v1/rewards" + route
		mounted[key] = true
		op, exists := documented[key]
		if !exists {
			t.Fatalf("undocumented operation %s", key)
		}
		if op["operationId"] == nil || op["security"] == nil || op["responses"] == nil {
			t.Fatalf("incomplete operation %s", key)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	for key := range documented {
		if !mounted[key] {
			t.Fatalf("documented but unmounted operation %s", key)
		}
	}
	if len(mounted) != 10 {
		t.Fatalf("expected 10 mounted operations, got %d", len(mounted))
	}
	adjust := documented["POST /api/v1/rewards/admin/adjust"]
	fields := adjust["requestBody"].(map[string]any)["content"].(map[string]any)["application/json"].(map[string]any)["schema"].(map[string]any)["properties"].(map[string]any)
	values := fields["subjectType"].(map[string]any)["enum"].([]any)
	if len(values) != 2 || values[0] != string(rewards.SubjectUser) || values[1] != string(rewards.SubjectSchool) {
		t.Fatalf("subjectType contract does not match domain: %v", values)
	}
	if rewards.ValidSubjectType("student") {
		t.Fatal("student must not be accepted as account subject type")
	}
}
