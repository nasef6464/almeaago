package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"regexp"
	"slices"
	"sort"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
	"gopkg.in/yaml.v3"

	"github.com/nasef6464/almeaago/internal/platform/config"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
)

// buildServer wires HTTP dependencies without starting listeners or the outbox worker.
func buildServer(cfg config.Config, logger *slog.Logger, db *pgxpool.Pool, redisClient *redis.Client) (*http.Server, *rewardsapp.Service) {
	return buildServerWithProbe(context.Background(), false, cfg, logger, db, redisClient)
}

var routeToken = regexp.MustCompile(`\{[^}]+\}`)

// Walk the actual composition root without dialing services. Handle() exposes
// all verbs to chi.Walk, so use the methods accepted by those handlers.
func TestMountedOpenAPI(t *testing.T) {
	server, _ := buildServer(config.Config{}, slog.Default(), nil, nil)
	restricted := map[string]string{
		"/api/v1/learning/navigation-preferences": "GET PATCH",
		"/api/v1/learning/evidence":               "GET",
		"/api/v1/public/mock-exams":               "GET",
	}
	key := func(method, path string) string {
		return strings.ToUpper(method) + " " + routeToken.ReplaceAllString(strings.TrimSuffix(path, "/"), "{}")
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
	// PR CI supplies the actual base specification. Compare individual defects
	// so fixing one route cannot pay for breaking another.
	var base struct{ Paths map[string]map[string]any }
	basePath := os.Getenv("OPENAPI_BASE_SPEC")
	if basePath != "" {
		raw, err := os.ReadFile(basePath)
		if err != nil {
			t.Fatal(err)
		}
		if err = yaml.Unmarshal(raw, &base); err != nil {
			t.Fatal(err)
		}
		if len(base.Paths) == 0 {
			t.Fatal("empty OpenAPI base specification")
		}
	}
	documented := 0
	remaining := 0
	operationIDs := make(map[string]string)
	for path, item := range spec.Paths {
		for method := range item {
			switch method {
			case "get", "post", "put", "patch", "delete", "head", "options", "trace":
				op, _ := item[method].(map[string]any)
				route := method + " " + path
				id, _ := op["operationId"].(string)
				if strings.TrimSpace(id) == "" {
					t.Errorf("%s: missing operationId", route)
				} else if previous, ok := operationIDs[id]; ok {
					t.Errorf("%s: operationId %q already used by %s", route, id, previous)
				}
				operationIDs[id] = route
				if responses, _ := op["responses"].(map[string]any); len(responses) == 0 {
					t.Errorf("%s: missing responses", route)
				}
				issues := contractIssues(path, item, op)
				remaining += len(issues)
				if len(issues) > 0 && basePath != "" {
					prior := base.Paths[path]
					old, exists := prior[method].(map[string]any)
					var known []string
					if exists {
						known = contractIssues(path, prior, old)
					}
					for _, issue := range issues {
						if !slices.Contains(known, issue) {
							t.Errorf("%s: %s", route, issue)
						}
					}
				}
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
	t.Logf("matched %d, undocumented %d, parameter/response issues %d, base compared %t", documented, len(missing), remaining, basePath != "")
	inventory, err := os.ReadFile("../../api/openapi/coverage-gaps.txt")
	if err != nil {
		t.Fatal(err)
	}
	for _, change := range coverageChanges(missing, string(inventory)) {
		t.Error(change)
	}
}

func contractIssues(path string, item, op map[string]any) []string {
	issues := pathParameterChanges(path, item["parameters"], op["parameters"])
	responses, _ := op["responses"].(map[string]any)
	for code, raw := range responses {
		response, _ := raw.(map[string]any)
		if response["$ref"] != nil {
			continue
		}
		desc, _ := response["description"].(string)
		if strings.TrimSpace(desc) == "" {
			issues = append(issues, code+" missing response description")
		}
		for field := range response {
			switch field {
			case "description", "headers", "links", "content":
				continue
			}
			if !strings.HasPrefix(field, "x-") {
				issues = append(issues, code+" unexpected response field "+field)
			}
		}
	}
	return issues
}

func TestContractIssues(t *testing.T) {
	var op map[string]any
	if err := yaml.Unmarshal([]byte("responses:\n  '400': {description: Missing, invalid}\n  '404': {description: 'Missing, invalid'}\n"), &op); err != nil {
		t.Fatal(err)
	}
	issues := contractIssues("/example", nil, op)
	if len(issues) != 1 || issues[0] != "400 unexpected response field invalid" {
		t.Fatal(issues)
	}
}

// Operation parameters override declarations inherited from the path item.
func pathParameterChanges(path string, levels ...any) []string {
	required := map[string]bool{}
	var problems []string
	for _, level := range levels {
		params, _ := level.([]any)
		for _, raw := range params {
			param, _ := raw.(map[string]any)
			if param["in"] != "path" {
				continue
			}
			name, _ := param["name"].(string)
			required[name] = param["required"] == true
		}
	}
	for _, token := range routeToken.FindAllString(path, -1) {
		name := token[1 : len(token)-1]
		if !required[name] {
			problems = append(problems, "missing required path parameter "+name)
		}
		delete(required, name)
	}
	for name := range required {
		problems = append(problems, "unused path parameter "+name)
	}
	sort.Strings(problems)
	return problems
}

func TestPathParameterChanges(t *testing.T) {
	shared := []any{map[string]any{"in": "path", "name": "id", "required": true}}
	if changes := pathParameterChanges("/courses/{id}", shared, nil); len(changes) != 0 {
		t.Fatal(changes)
	}
	override := []any{
		map[string]any{"in": "path", "name": "id", "required": false},
		map[string]any{"in": "query", "name": "courseId", "required": true},
		map[string]any{"in": "path", "name": "other", "required": true},
	}
	changes := pathParameterChanges("/courses/{courseId}/{id}", shared, override)
	if len(changes) != 3 {
		t.Fatalf("expected missing, optional and unused parameter errors, got %v", changes)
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
