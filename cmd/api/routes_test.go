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
	for _, route := range missing {
		t.Log("missing", route)
	}
}
