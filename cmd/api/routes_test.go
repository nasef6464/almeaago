package main

import (
	"log/slog"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"gopkg.in/yaml.v3"

	"github.com/nasef6464/almeaago/internal/platform/config"
)

// Walk the actual composition root without dialing services. Handle() exposes
// all verbs to chi.Walk, so use the methods accepted by those handlers.
func TestMountedOpenAPI(t *testing.T) {
	server, _ := buildServer(config.Config{}, slog.Default(), nil, nil)
	restricted := map[string]string{
		"/api/v1/learning/navigation-preferences": "GET PATCH",
		"/api/v1/learning/evidence":               "GET",
		"/api/v1/public/mock-exams":               "GET",
	}
	params := regexp.MustCompile(`\{[^}]+\}`)
	key := func(method, path string) string {
		return strings.ToUpper(method) + " " + params.ReplaceAllString(strings.TrimSuffix(path, "/"), "{}")
	}
	mounted := map[string]string{}
	if err := chi.Walk(server.Handler.(chi.Routes), func(method, path string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if allowed, ok := restricted[path]; ok && !strings.Contains(" "+allowed+" ", " "+method+" ") {
			return nil
		}
		mounted[key(method, path)] = method + " " + path
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile("../../api/openapi/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var spec struct{ Paths map[string]map[string]any }
	if err = yaml.Unmarshal(data, &spec); err != nil {
		t.Fatal(err)
	}
	documented := 0
	for path, item := range spec.Paths {
		for method := range item {
			switch method {
			case "get", "post", "put", "patch", "delete", "head", "options", "trace":
				k := key(method, path)
				if _, ok := mounted[k]; !ok {
					t.Errorf("unmatched OpenAPI operation: %s %s", method, path)
					continue
				}
				delete(mounted, k)
				documented++
			}
		}
	}
	if documented == 0 {
		t.Fatal("no documented routes matched")
	}
	var missing []string
	for _, route := range mounted {
		missing = append(missing, route)
	}
	sort.Strings(missing)
	t.Logf("matched %d, undocumented %d", documented, len(missing))
	inventory, err := os.ReadFile("../../api/openapi/coverage-gaps.txt")
	if err != nil {
		t.Fatal(err)
	}
	for _, change := range coverageChanges(missing, string(inventory)) {
		t.Error(change)
	}
}

// Compare identities, not counts. A newly documented endpoint must never
// mask a new gap in the same PR. Remove resolved rows in that change.
func coverageChanges(missing []string, inventory string) []string {
	known := make(map[string]bool)
	for _, row := range strings.Split(inventory, "\n") {
		if route := strings.TrimSpace(row); route != "" {
			known[route] = true
		}
	}
	var changes []string
	for _, route := range missing {
		if !known[route] {
			changes = append(changes, "document new operation: "+route)
		}
		delete(known, route)
	}
	for route := range known {
		changes = append(changes, "remove resolved gap: "+route)
	}
	sort.Strings(changes)
	return changes
}

func TestCoverageChanges(t *testing.T) {
	if changes := coverageChanges([]string{"GET /a"}, "GET /a\r\n"); len(changes) != 0 {
		t.Fatal(changes)
	}
	changes := coverageChanges([]string{"POST /a"}, "GET /a\n")
	if len(changes) != 2 || changes[0] != "document new operation: POST /a" || changes[1] != "remove resolved gap: GET /a" {
		t.Fatalf("expected both a new gap and a stale entry, got %v", changes)
	}
}
