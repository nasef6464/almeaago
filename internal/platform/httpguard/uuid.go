package httpguard

import (
	"net/http"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"
)

var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// ValidUUID reports whether value is a canonical hyphenated UUID, the only
// shape PostgreSQL uuid columns in this codebase accept. Anything else is a
// client error (400), never a database cast failure (500). The match is
// exact: surrounding whitespace is not trimmed, because path parameters
// reach handlers (and SQL casts) untrimmed.
func ValidUUID(value string) bool {
	return uuidPattern.MatchString(value)
}

// isUUIDParamName reports whether a path or query parameter name denotes a
// UUID identifier by this codebase's naming convention: "id" or a name
// ending in "Id"/"ID" (schoolId, questionID, ...). Code-like parameters
// (code, provider, kind, version, revision, ordinal, verificationCode)
// deliberately do not match.
func isUUIDParamName(name string) bool {
	return name == "id" || strings.HasSuffix(name, "Id") || strings.HasSuffix(name, "ID")
}

// UUIDParams rejects a request with 400 when any named chi path parameter is
// present but not a UUID. Parameters absent from the matched route are
// ignored, so one middleware can guard a whole router whose routes use
// different subsets of the names. It runs before authentication: a malformed
// identifier reveals nothing about whether a resource exists.
//
// It must be attached with router.With or inside router.Group. chi runs
// router.Use middleware before routing, when URL parameters are still
// empty, so Use(UUIDParams(...)) silently guards nothing; GuardUUIDs is
// the mount-level alternative that does not have that trap.
func UUIDParams(names ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			for _, name := range names {
				if value := chi.URLParam(r, name); value != "" && !ValidUUID(value) {
					writeGuardError(w, http.StatusBadRequest, "Invalid identifier")
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// UUIDQueryParams is UUIDParams for query parameters: an absent or empty
// value is a legitimate "no filter", a present non-UUID value is a 400.
// Every repeated value is checked, not only the first, and values are
// trimmed because query handlers in this codebase trim before use.
func UUIDQueryParams(names ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !validUUIDQueryValues(r, names) {
				writeGuardError(w, http.StatusBadRequest, "Invalid identifier")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func validUUIDQueryValues(r *http.Request, names []string) bool {
	query := r.URL.Query()
	for _, name := range names {
		for _, value := range query[name] {
			if value = strings.TrimSpace(value); value != "" && !ValidUUID(value) {
				return false
			}
		}
	}
	return true
}

// GuardUUIDs wraps a mounted handler so malformed UUID identifiers are a
// 400 before any handler, authentication, or SQL cast runs. When next is a
// chi router it matches the route first (without serving it) and validates
// every id-like path parameter the matched pattern declares, plus every
// id-like query parameter; unmatched routes pass through untouched so 404
// and 405 keep their meaning. Non-chi handlers still get the query check.
//
// httpserver applies GuardUUIDs to every mount, which is what makes the
// guard platform-wide: a new domain router is covered by construction
// instead of by remembering a per-route middleware. Matching costs one
// extra tree walk per request and no I/O.
func GuardUUIDs(next http.Handler) http.Handler {
	if next == nil {
		return next
	}
	if routes, ok := next.(chi.Routes); ok {
		// Preserve chi.Routes so chi.Mount records the subroutes and
		// chi.Walk (the OpenAPI coverage gate) sees the domain routes
		// instead of one opaque wildcard per mount. Serving still runs
		// the guard below.
		return guardedRoutes{routes: routes, next: next}
	}
	return guardUUIDsHandler(next)
}

type guardedRoutes struct {
	routes chi.Routes
	next   http.Handler
}

func (g guardedRoutes) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	guardUUIDsHandler(g.next).ServeHTTP(w, r)
}

func (g guardedRoutes) Routes() []chi.Route { return g.routes.Routes() }

func (g guardedRoutes) Middlewares() chi.Middlewares {
	return append(chi.Middlewares{GuardUUIDs}, g.routes.Middlewares()...)
}

func (g guardedRoutes) Match(rctx *chi.Context, method, path string) bool {
	return g.routes.Match(rctx, method, path)
}

func (g guardedRoutes) Find(rctx *chi.Context, method, path string) string {
	return g.routes.Find(rctx, method, path)
}

func guardUUIDsHandler(next http.Handler) http.Handler {
	router, isRouter := next.(chi.Router)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if isRouter {
			params, matched := matchRouteParams(router, r)
			if !matched {
				next.ServeHTTP(w, r)
				return
			}
			for i, name := range params.Keys {
				if isUUIDParamName(name) && params.Values[i] != "" && !ValidUUID(params.Values[i]) {
					writeGuardError(w, http.StatusBadRequest, "Invalid identifier")
					return
				}
			}
		}
		// Provider webhooks choose their own query parameters; an id-like
		// name there is theirs, not a platform UUID filter, and must reach
		// signature verification untouched.
		if !strings.Contains(r.URL.Path, "/webhooks/") && !validUUIDQueryValues(r, uuidQueryNames(r)) {
			writeGuardError(w, http.StatusBadRequest, "Invalid identifier")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// matchRouteParams resolves the route chi would serve for this request
// inside a mounted subrouter. The mount remainder lives in the parent route
// context's RoutePath; direct (unmounted) use falls back to the URL path.
// HEAD falls back to the GET pattern chi serves it from.
func matchRouteParams(router chi.Router, r *http.Request) (chi.RouteParams, bool) {
	path := r.URL.Path
	if routeCtx := chi.RouteContext(r.Context()); routeCtx != nil && routeCtx.RoutePath != "" {
		path = routeCtx.RoutePath
	}
	methods := []string{r.Method}
	if r.Method == http.MethodHead {
		methods = append(methods, http.MethodGet)
	}
	for _, method := range methods {
		routeCtx := chi.NewRouteContext()
		if router.Match(routeCtx, method, path) {
			return routeCtx.URLParams, true
		}
	}
	return chi.RouteParams{}, false
}

func uuidQueryNames(r *http.Request) []string {
	names := make([]string, 0, len(r.URL.Query()))
	for name := range r.URL.Query() {
		if isUUIDParamName(name) {
			names = append(names, name)
		}
	}
	return names
}
