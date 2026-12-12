package httpserver

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"testing"
)

// TestCSRFWriteRouteGuard walks every chi write-route registration under
// internal/ and fails when a handler authenticates by session cookie but
// never verifies CSRF, unless the route is on the explicit exception list
// below. The production session cookie is SameSite=None, so an unverified
// authenticated write is reachable cross-site.
//
// A handler counts as CSRF-verified when it (or a same-package method it
// delegates to) calls VerifyCSRF directly, or calls the package auth helper
// (authn/authenticate) with a literal true, or with a boolean derived from
// comparing r.Method to a write method. Auth helper definitions themselves
// are never followed, because they verify only when their flag is set.
func TestCSRFWriteRouteGuard(t *testing.T) {
	root := filepath.Join("..", "..", "..")
	packages, err := loadGuardPackages(filepath.Join(root, "internal"))
	if err != nil {
		t.Fatal(err)
	}

	var violations []string
	routes := 0
	for dir, pkg := range packages {
		for _, route := range pkg.routes {
			routes++
			key := dir + "|" + route.method + "|" + route.path
			if _, ok := csrfGuardExceptions[key]; ok {
				continue
			}
			handler := pkg.resolve(route)
			if handler == nil {
				violations = append(violations, fmt.Sprintf(
					"%s %s (%s): handler %q could not be resolved; teach the guard this pattern or add a documented exception",
					route.method, route.path, dir, route.handlerName))
				continue
			}
			flags := pkg.classify(handler, map[*ast.FuncDecl]bool{})
			if !flags.csrfVerified {
				kind := "unauthenticated"
				if flags.authenticated {
					kind = "authenticated"
				}
				violations = append(violations, fmt.Sprintf(
					"%s %s (%s, handler %s): %s write route without CSRF verification and no documented exception",
					route.method, route.path, dir, route.handlerName, kind))
			}
		}
	}
	if routes < 200 {
		t.Fatalf("guard only saw %d write routes; route discovery is broken", routes)
	}
	if len(violations) > 0 {
		sort.Strings(violations)
		t.Fatalf("CSRF write-route guard found %d violation(s):\n%s",
			len(violations), strings.Join(violations, "\n"))
	}
}

// csrfGuardExceptions is the explicit, reviewed list of write routes that
// legitimately skip session CSRF verification. Every entry needs a reason.
// Adding a route here is a security decision, not a way to silence the guard.
var csrfGuardExceptions = map[string]string{
	// Pre-session auth writes: no session cookie exists yet, so no CSRF
	// token can exist. Login CSRF is a separate, lower-severity discussion.
	"internal/identity/transport/http|POST|/register":             "pre-session",
	"internal/identity/transport/http|POST|/login":                "pre-session",
	"internal/identity/transport/http|POST|/login/national-id":    "pre-session",
	"internal/identity/transport/http|POST|/login/phone-password": "pre-session",
	"internal/identity/transport/http|POST|/whatsapp/start":       "pre-session",
	"internal/identity/transport/http|POST|/whatsapp/verify":      "pre-session",
	"internal/identity/transport/http|POST|/forgot-password":      "pre-session",
	"internal/identity/transport/http|POST|/reset-password":       "pre-session, reset token is the credential",
	"internal/identity/transport/http|POST|/email/verify":         "pre-session, verification token is the credential",
	// Payment webhooks authenticate by provider HMAC signature, not cookie.
	"internal/commerce/transport/http|POST|/webhooks/tap":        "HMAC-signed webhook, no cookie auth",
	"internal/commerce/transport/http|POST|/webhooks/{provider}": "HMAC-signed webhook, no cookie auth",
	// Authenticated but read-only price calculation; it mutates nothing.
	"internal/commerce/transport/http|POST|/discounts/preview": "read-only calculation",
	// Anonymous public/barcode assessment sessions: no session cookie, the
	// entry code plus per-participant key and idempotency keys are the
	// credential, and results never mix into account mastery.
	"internal/assessment/transport/http|POST|/{code}/start":  "anonymous public session, entry code is the credential",
	"internal/assessment/transport/http|POST|/{code}/submit": "anonymous public session, entry code is the credential",
	// Public school inquiry submission, no session.
	"internal/organizations/transport/http|POST|/inquiries": "public submission, no session",
	// Dual-mount bridge delegating to the school-contracts handler, whose
	// PUT upsert verifies CSRF itself.
	"internal/platform/httpserver|PUT|/api/v1/schools/{schoolId}/contract": "delegates to CSRF-verifying school-contracts handler",
}

type guardRoute struct {
	method      string
	path        string
	handlerName string
	receiverVar string
	varTypes    map[string]string
}

type guardPackage struct {
	funcs []*ast.FuncDecl
	// byReceiverName indexes methods as "ReceiverType.name" and plain
	// functions as ".name".
	byReceiverName map[string][]*ast.FuncDecl
	routes         []guardRoute
}

func loadGuardPackages(internalDir string) (map[string]*guardPackage, error) {
	packages := map[string]*guardPackage{}
	err := filepath.WalkDir(internalDir, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		dir := filepath.Dir(path)
		relDir, err := filepath.Rel(filepath.Dir(internalDir), dir)
		if err != nil {
			return err
		}
		pkg := packages[filepath.ToSlash(relDir)]
		if pkg == nil {
			pkg = &guardPackage{byReceiverName: map[string][]*ast.FuncDecl{}}
			packages[filepath.ToSlash(relDir)] = pkg
		}
		fset := token.NewFileSet()
		file, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			return fmt.Errorf("parse %s: %w", path, err)
		}
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok {
				continue
			}
			pkg.funcs = append(pkg.funcs, fn)
			key := receiverType(fn) + "." + fn.Name.Name
			pkg.byReceiverName[key] = append(pkg.byReceiverName[key], fn)
			pkg.routes = append(pkg.routes, guardRoutesIn(fn)...)
		}
		return nil
	})
	return packages, err
}

var guardWriteMethods = map[string]string{
	"Post": "POST", "Put": "PUT", "Patch": "PATCH", "Delete": "DELETE",
}

func guardRoutesIn(fn *ast.FuncDecl) []guardRoute {
	if fn.Body == nil {
		return nil
	}
	varTypes := map[string]string{}
	ast.Inspect(fn.Body, func(node ast.Node) bool {
		assign, ok := node.(*ast.AssignStmt)
		if !ok || len(assign.Lhs) != 1 || len(assign.Rhs) != 1 {
			return true
		}
		ident, ok := assign.Lhs[0].(*ast.Ident)
		if !ok {
			return true
		}
		if typeName := compositeTypeName(assign.Rhs[0]); typeName != "" {
			varTypes[ident.Name] = typeName
		}
		return true
	})

	var routes []guardRoute
	ast.Inspect(fn.Body, func(node ast.Node) bool {
		call, ok := node.(*ast.CallExpr)
		if !ok || len(call.Args) < 2 {
			return true
		}
		selector, ok := call.Fun.(*ast.SelectorExpr)
		if !ok {
			return true
		}
		method, ok := guardWriteMethods[selector.Sel.Name]
		if !ok {
			return true
		}
		literal, ok := call.Args[0].(*ast.BasicLit)
		if !ok || literal.Kind != token.STRING {
			return true
		}
		path, err := strconv.Unquote(literal.Value)
		if err != nil || !strings.HasPrefix(path, "/") {
			return true
		}
		handlerName, receiverVar := handlerRef(call.Args[1])
		routes = append(routes, guardRoute{
			method: method, path: path, handlerName: handlerName,
			receiverVar: receiverVar, varTypes: varTypes,
		})
		return true
	})
	return routes
}

// handlerRef extracts "name" and the receiver variable from handler
// expressions like h.method, handler.method or limit.wrap(handler.method).
func handlerRef(expr ast.Expr) (name, receiverVar string) {
	switch value := expr.(type) {
	case *ast.SelectorExpr:
		if ident, ok := value.X.(*ast.Ident); ok {
			return value.Sel.Name, ident.Name
		}
	case *ast.CallExpr:
		// Handler factory: h.deleteKind("course") returns the handler, so
		// the factory body (including its returned closure) is classified.
		if selector, ok := value.Fun.(*ast.SelectorExpr); ok {
			if ident, ok := selector.X.(*ast.Ident); ok {
				for _, arg := range value.Args {
					if _, isString := arg.(*ast.BasicLit); isString {
						return selector.Sel.Name, ident.Name
					}
				}
			}
		}
		for _, arg := range value.Args {
			if name, receiverVar := handlerRef(arg); name != "" {
				return name, receiverVar
			}
		}
	case *ast.Ident:
		return value.Name, ""
	}
	return "", ""
}

func compositeTypeName(expr ast.Expr) string {
	switch value := expr.(type) {
	case *ast.UnaryExpr:
		return compositeTypeName(value.X)
	case *ast.CompositeLit:
		switch typ := value.Type.(type) {
		case *ast.Ident:
			return typ.Name
		case *ast.SelectorExpr:
			return typ.Sel.Name
		}
	}
	return ""
}

func receiverType(fn *ast.FuncDecl) string {
	if fn.Recv == nil || len(fn.Recv.List) == 0 {
		return ""
	}
	switch typ := fn.Recv.List[0].Type.(type) {
	case *ast.StarExpr:
		if ident, ok := typ.X.(*ast.Ident); ok {
			return ident.Name
		}
	case *ast.Ident:
		return typ.Name
	}
	return ""
}

func (pkg *guardPackage) resolve(route guardRoute) *ast.FuncDecl {
	if route.handlerName == "" {
		return nil
	}
	if receiver := route.varTypes[route.receiverVar]; receiver != "" {
		if found := pkg.byReceiverName[receiver+"."+route.handlerName]; len(found) == 1 {
			return found[0]
		}
	}
	var matches []*ast.FuncDecl
	for _, fn := range pkg.funcs {
		if fn.Name.Name == route.handlerName {
			matches = append(matches, fn)
		}
	}
	if len(matches) == 1 {
		return matches[0]
	}
	return nil
}

type guardFlags struct {
	authenticated bool
	csrfVerified  bool
}

var guardAuthHelpers = map[string]bool{
	"authn": true, "authenticate": true, "authenticateOptional": true,
}

func (pkg *guardPackage) classify(fn *ast.FuncDecl, seen map[*ast.FuncDecl]bool) guardFlags {
	var flags guardFlags
	if fn == nil || fn.Body == nil || seen[fn] {
		return flags
	}
	seen[fn] = true

	// Booleans derived from a write-method comparison, e.g.
	// apply := r.Method == http.MethodPost, count as CSRF-on for writes.
	methodBools := map[string]bool{}
	ast.Inspect(fn.Body, func(node ast.Node) bool {
		assign, ok := node.(*ast.AssignStmt)
		if !ok || len(assign.Lhs) != 1 || len(assign.Rhs) != 1 {
			return true
		}
		ident, ok := assign.Lhs[0].(*ast.Ident)
		if ok && isWriteMethodComparison(assign.Rhs[0]) {
			methodBools[ident.Name] = true
		}
		return true
	})

	ast.Inspect(fn.Body, func(node ast.Node) bool {
		call, ok := node.(*ast.CallExpr)
		if !ok {
			return true
		}
		selector, isSelector := call.Fun.(*ast.SelectorExpr)
		if isSelector {
			switch selector.Sel.Name {
			case "VerifyCSRF":
				flags.csrfVerified = true
				return true
			case "Authenticate":
				flags.authenticated = true
				return true
			}
			if guardAuthHelpers[selector.Sel.Name] {
				flags.authenticated = true
				if len(call.Args) >= 3 && csrfArgEnabled(call.Args[2], methodBools) {
					flags.csrfVerified = true
				}
				return true
			}
			// Delegation to another method on the same receiver type.
			if ident, ok := selector.X.(*ast.Ident); ok && ident.Name == "h" {
				for _, target := range pkg.byReceiverName[receiverType(fn)+"."+selector.Sel.Name] {
					sub := pkg.classify(target, seen)
					flags.authenticated = flags.authenticated || sub.authenticated
					flags.csrfVerified = flags.csrfVerified || sub.csrfVerified
				}
			}
			return true
		}
		// Delegation to a plain function in the same package.
		if ident, ok := call.Fun.(*ast.Ident); ok {
			for _, target := range pkg.byReceiverName["."+ident.Name] {
				sub := pkg.classify(target, seen)
				flags.authenticated = flags.authenticated || sub.authenticated
				flags.csrfVerified = flags.csrfVerified || sub.csrfVerified
			}
		}
		return true
	})
	return flags
}

func csrfArgEnabled(expr ast.Expr, methodBools map[string]bool) bool {
	switch value := expr.(type) {
	case *ast.Ident:
		return value.Name == "true" || methodBools[value.Name]
	default:
		return isWriteMethodComparison(expr)
	}
}

func isWriteMethodComparison(expr ast.Expr) bool {
	binary, ok := expr.(*ast.BinaryExpr)
	if !ok || binary.Op != token.EQL {
		return false
	}
	for _, side := range []ast.Expr{binary.X, binary.Y} {
		selector, ok := side.(*ast.SelectorExpr)
		if !ok {
			continue
		}
		switch selector.Sel.Name {
		case "MethodPost", "MethodPut", "MethodPatch", "MethodDelete":
			return true
		}
	}
	return false
}
