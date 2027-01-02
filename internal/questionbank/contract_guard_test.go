package questionbank_test

// Contract guard for the unified question contract (docs/question-contract-v2.md).
//
// It proves, from the source tree, that today every question-content write
// funnels through ONE validation point (application.normalizeVersion) and
// that no new entrance, writer, or VersionCommand construction can appear
// silently. The allowlists below may only shrink: adding an entry requires
// updating docs/question-contract-v2.md in the same change and classifying
// the new entrance there; removing a writer must remove its entry here.
// The single classified non-product writer is the local demo seed
// (cmd/seed/rich.go, docs §2.1); test 3 ties its exemption to the seed's
// fail-closed local-only gates so the exemption cannot outlive them.

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
)

// moduleRoot resolves the repository root from this file's location:
// internal/questionbank/contract_guard_test.go -> ../../
func moduleRoot(t *testing.T) string {
	t.Helper()
	wd, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	root := filepath.Clean(filepath.Join(wd, "..", ".."))
	if _, err := os.Stat(filepath.Join(root, "go.mod")); err != nil {
		t.Fatalf("module root not found from %s: %v", wd, err)
	}
	return root
}

func goFiles(t *testing.T, root, dir string) []string {
	t.Helper()
	var files []string
	err := filepath.WalkDir(filepath.Join(root, dir), func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		if strings.HasSuffix(path, ".go") && !strings.HasSuffix(path, "_test.go") {
			rel, err := filepath.Rel(root, path)
			if err != nil {
				return err
			}
			files = append(files, filepath.ToSlash(rel))
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(files)
	return files
}

func parseFile(t *testing.T, root, rel string) *ast.File {
	t.Helper()
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, filepath.Join(root, rel), nil, 0)
	if err != nil {
		t.Fatalf("parse %s: %v", rel, err)
	}
	return file
}

func assertExactSet(t *testing.T, what string, got, want []string) {
	t.Helper()
	sort.Strings(got)
	sort.Strings(want)
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("%s changed.\n got: %v\nwant: %v\n"+
			"If this is a deliberate new question entrance/writer, classify it in "+
			"docs/question-contract-v2.md first; allowlists there and here may only shrink otherwise.",
			what, got, want)
	}
}

// 1. normalizeVersion is called from exactly the three known entrances:
// manual create, append-version (written update / authoring edit), and
// batch import (direct JSON + factory package adapter). A fourth caller is
// a new entrance and must be classified in the contract doc.
func TestContractGuardNormalizeVersionCallers(t *testing.T) {
	root := moduleRoot(t)
	var callers []string
	for _, rel := range goFiles(t, root, "internal/questionbank/application") {
		if strings.HasSuffix(rel, "version_input.go") {
			continue // the definition itself
		}
		file := parseFile(t, root, rel)
		found := false
		ast.Inspect(file, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok {
				return true
			}
			if id, ok := call.Fun.(*ast.Ident); ok && id.Name == "normalizeVersion" {
				found = true
			}
			return true
		})
		if found {
			callers = append(callers, rel)
		}
	}
	assertExactSet(t, "normalizeVersion callers", callers, []string{
		"internal/questionbank/application/create.go",
		"internal/questionbank/application/import_service.go",
		"internal/questionbank/application/version.go",
	})
}

// 2. A populated VersionCommand (the validated write model) may only be
// constructed inside normalizeVersion. Anywhere else it would bypass the
// single validation point. Empty literals (error returns) are fine.
func TestContractGuardVersionCommandConstruction(t *testing.T) {
	root := moduleRoot(t)
	var offenders []string
	for _, rel := range goFiles(t, root, "internal") {
		if rel == "internal/questionbank/application/version_input.go" {
			continue
		}
		file := parseFile(t, root, rel)
		ast.Inspect(file, func(n ast.Node) bool {
			lit, ok := n.(*ast.CompositeLit)
			if !ok || len(lit.Elts) == 0 {
				return true
			}
			sel, ok := lit.Type.(*ast.SelectorExpr)
			if ok && sel.Sel.Name == "VersionCommand" {
				offenders = append(offenders, rel)
			}
			return true
		})
	}
	if len(offenders) > 0 {
		t.Errorf("populated VersionCommand constructed outside normalizeVersion: %v", offenders)
	}
}

// 3. Raw SQL writes to the question tables exist only in the two repository
// writers (single create/append in store.go, batch import in import.go),
// question_section.go for the section only, and the one classified
// non-product writer: cmd/seed/rich.go, the synthetic local demo seed
// (docs/question-contract-v2.md §2.1). The seed is not an entrance: it has
// no HTTP route, writes fixed DEMO- codes/IDs idempotently, and cmd/seed
// refuses non-local/production targets before connecting. Its exemption is
// tied to those gates below — weakening them fails this guard — and any
// second seed writer is a new classification, not a silent addition.
func TestContractGuardQuestionTableWriters(t *testing.T) {
	root := moduleRoot(t)
	writeRe := regexp.MustCompile(`(?i)\b(INSERT\s+INTO|UPDATE)\s+(questions|question_versions|question_options)\b`)
	var writers []string
	for _, rel := range append(goFiles(t, root, "internal"), goFiles(t, root, "cmd")...) {
		raw, err := os.ReadFile(filepath.Join(root, rel))
		if err != nil {
			t.Fatal(err)
		}
		if writeRe.Match(raw) {
			writers = append(writers, rel)
		}
	}
	assertExactSet(t, "question table SQL writers", writers, []string{
		"cmd/seed/rich.go", // classified seed-only writer, docs §2.1
		"internal/questionbank/repository/postgres/import.go",
		"internal/questionbank/repository/postgres/question_section.go",
		"internal/questionbank/repository/postgres/store.go",
	})

	// The seed exemption holds only while its fail-closed local-only gates
	// and synthetic identity stay in place.
	seedMain, err := os.ReadFile(filepath.Join(root, "cmd/seed/main.go"))
	if err != nil {
		t.Fatal(err)
	}
	for _, gate := range []string{
		"ALLOW_SEED", "authorizedLocalHosts",
		"prohibitedEnvironments", "prohibitedRemoteHostSuffixes",
	} {
		if !strings.Contains(string(seedMain), gate) {
			t.Errorf("seed gate %q missing from cmd/seed/main.go; "+
				"the §2.1 seed-only classification no longer holds", gate)
		}
	}
	seedRich, err := os.ReadFile(filepath.Join(root, "cmd/seed/rich.go"))
	if err != nil {
		t.Fatal(err)
	}
	for _, marker := range []string{"seedRichDemo", "DEMO-QNT-"} {
		if !strings.Contains(string(seedRich), marker) {
			t.Errorf("synthetic seed marker %q missing from cmd/seed/rich.go; "+
				"the §2.1 seed-only classification no longer holds", marker)
		}
	}
}

// 4. The HTTP surface of the question bank is exactly the classified route
// set. Content-writing routes are POST /, POST /{id}/versions and
// POST /import-batches; everything else is workflow/assignment/collection/
// template/section metadata or reads. A new route must be classified in
// docs/question-contract-v2.md before it lands.
func TestContractGuardQuestionRoutes(t *testing.T) {
	root := moduleRoot(t)
	var routes []string
	for _, rel := range goFiles(t, root, "internal/questionbank/transport/http") {
		file := parseFile(t, root, rel)
		ast.Inspect(file, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok || len(call.Args) == 0 {
				return true
			}
			sel, ok := call.Fun.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			switch sel.Sel.Name {
			case "Get", "Post", "Put", "Patch", "Delete":
			default:
				return true
			}
			lit, ok := call.Args[0].(*ast.BasicLit)
			if !ok || lit.Kind != token.STRING {
				return true
			}
			path, err := strconv.Unquote(lit.Value)
			if err != nil || !strings.HasPrefix(path, "/") {
				return true // e.g. r.URL.Query().Get("pathId") is not a route
			}
			routes = append(routes, strings.ToUpper(sel.Sel.Name)+" "+path)
			return true
		})
	}
	assertExactSet(t, "questionbank HTTP routes", routes, []string{
		"DELETE /{id}",
		"DELETE /classroom-templates/{id}",
		"GET /",
		"GET /classroom-templates",
		"GET /collection-catalog",
		"GET /collections",
		"GET /collections/{collectionId}/members/filter",
		"GET /coverage",
		"GET /import-batches/{batchCode}",
		"GET /import-similarity-candidates",
		"GET /{id}",
		"GET /{id}/collections",
		"GET /{id}/section",
		"GET /{id}/staff",
		"PATCH /{id}/assignment",
		"PATCH /{id}/workflow",
		"POST /",
		"POST /bulk-delete",
		"POST /classroom-templates",
		"POST /collections",
		"POST /collections/{collectionId}/members",
		"POST /collections/{collectionId}/members/filter",
		"POST /create-reservations",
		"POST /duplicate-stem-preflight",
		"POST /import-batches",
		"POST /import-batches/{batchCode}/rollback",
		"POST /{id}/versions",
		"PUT /collections/{collectionId}",
		"PUT /{id}/collections",
		"PUT /{id}/section",
	})
}
