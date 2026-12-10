package operationshttp

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestOpenAPIOperationsContractParity(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "api", "openapi", "openapi.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	documented := map[string]bool{}
	path := ""
	for _, line := range strings.Split(string(raw), "\n") {
		if strings.HasPrefix(line, "  /api/v1/") {
			path = strings.TrimSuffix(strings.TrimSpace(line), ":")
			continue
		}
		if line == "components:" {
			break
		}
		if !strings.HasPrefix(path, "/api/v1/operations/") {
			continue
		}
		for _, method := range []string{"get", "post", "put", "patch", "delete"} {
			if strings.HasPrefix(line, "    "+method+":") {
				key := strings.ToUpper(method) + " " + path
				if documented[key] {
					t.Fatalf("duplicate OpenAPI operation %s", key)
				}
				documented[key] = true
			}
		}
	}

	r, ok := New(nil, nil).(chi.Routes)
	if !ok {
		t.Fatal("expected chi.Routes")
	}
	mounted := map[string]bool{}
	if err := chi.Walk(r, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		key := method + " /api/v1/operations" + route
		mounted[key] = true
		if !documented[key] {
			t.Fatalf("undocumented operations route %s", key)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	for key := range documented {
		if !mounted[key] {
			t.Fatalf("documented but unmounted operations route %s", key)
		}
	}
	if len(mounted) != 8 {
		t.Fatalf("expected 8 mounted operations routes, got %d", len(mounted))
	}
}
