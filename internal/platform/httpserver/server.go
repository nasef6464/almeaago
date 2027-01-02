package httpserver

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nasef6464/almeaago/internal/platform/httpguard"
	"github.com/nasef6464/almeaago/internal/platform/observability"
	"github.com/nasef6464/almeaago/internal/platform/ratelimit"
	"github.com/redis/go-redis/v9"
)

type Dependencies struct {
	Logger         *slog.Logger
	Metrics        *observability.HTTPMetrics
	AllowedOrigins string
	ProxyPolicy    ratelimit.ProxyPolicy
	// CSRFVerifier enables the global cookie-session CSRF backstop.
	// Nil disables it; production wiring in cmd/api always sets it.
	CSRFVerifier             httpguard.SessionCSRFVerifier
	DB                       *pgxpool.Pool
	Redis                    *redis.Client
	Identity                 http.Handler
	Organizations            http.Handler
	SchoolContracts          http.Handler
	Classroom                http.Handler
	Parents                  http.Handler
	Taxonomy                 http.Handler
	QuestionBank             http.Handler
	Assessments              http.Handler
	AssessmentAttempts       http.Handler
	AssessmentAssignments    http.Handler
	AssessmentPlacements     http.Handler
	AssessmentSessions       http.Handler
	PublicAssessmentSessions http.Handler
	Media                    http.Handler
	DevMedia                 http.Handler
	Courses                  http.Handler
	Lessons                  http.Handler
	Foundation               http.Handler
	Library                  http.Handler
	ContentManagement        http.Handler
	LearningSpaces           http.Handler
	LearningReview           http.Handler
	Mastery                  http.Handler
	LearningProgress         http.Handler
	SessionBookings          http.Handler
	StudyPlans               http.Handler
	Interventions            http.Handler
	Notifications            http.Handler
	Reports                  http.Handler
	Operations               http.Handler
	AI                       http.Handler
	Commerce                 http.Handler
	Rewards                  http.Handler
	LegacySchoolAccess       http.Handler
	Search                   http.Handler
	PublicArticles           http.Handler
	PublicMockExams          http.Handler
	NavigationPreferences    http.Handler
	LearningEvidence         http.Handler
	Quizzes                  http.Handler
}

func New(addr string, deps Dependencies) *http.Server {
	metrics := deps.Metrics
	if metrics == nil {
		metrics = observability.DefaultHTTPMetrics
	}
	router := chi.NewRouter()
	router.Use(
		middleware.RequestID,
		requestIDHeader,
		defaultNoStore,
		ratelimit.PreservePeerWithPolicy(deps.ProxyPolicy),
		metrics.Middleware,
		middleware.Recoverer,
		middleware.Compress(5),
		securityHeaders,
		corsAllowList(deps.AllowedOrigins),
		httpguard.CSRF(deps.CSRFVerifier),
		requestLogger(deps.Logger),
		backpressure(),
	)

	router.Get("/health/live", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "service": "almeaa-api"})
	})

	router.Get("/health/ready", func(w http.ResponseWriter, req *http.Request) {
		ctx, cancel := context.WithTimeout(req.Context(), 2*time.Second)
		defer cancel()

		if deps.DB == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{"status": "not_ready", "dependency": "postgres"})
			return
		}
		if err := deps.DB.Ping(ctx); err != nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{"status": "not_ready", "dependency": "postgres"})
			return
		}
		// Redis is optional (cache and realtime fan-out only). Report it, but never
		// fail readiness on it, or a Redis blip makes the host restart the API.
		if deps.Redis != nil {
			if err := deps.Redis.Ping(ctx).Err(); err != nil {
				writeJSON(w, http.StatusOK, map[string]any{"status": "ready", "degraded": []string{"redis"}})
				return
			}
		}

		writeJSON(w, http.StatusOK, map[string]any{"status": "ready"})
	})

	if deps.Identity != nil {
		mountGuarded(router, "/api/v1/auth", deps.Identity)
	}
	if deps.SchoolContracts != nil {
		mountGuarded(router, "/api/v1/school-contracts", deps.SchoolContracts)
		// Dual-mount contract route at /api/v1/schools/{schoolId}/contract with identical behavior
		schoolContractBridge := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			schoolID := chi.URLParam(r, "schoolId")
			reqCtx := context.WithValue(r.Context(), chi.RouteCtxKey, chi.NewRouteContext())
			adaptedReq := r.WithContext(reqCtx)
			adaptedReq.URL.Path = "/" + schoolID
			adaptedReq.URL.RawPath = "/" + schoolID
			deps.SchoolContracts.ServeHTTP(w, adaptedReq)
		})
		router.With(httpguard.UUIDParams("schoolId")).Get("/api/v1/schools/{schoolId}/contract", schoolContractBridge)
		router.With(httpguard.UUIDParams("schoolId")).Put("/api/v1/schools/{schoolId}/contract", schoolContractBridge)
	}
	if deps.Organizations != nil {
		mountGuarded(router, "/api/v1/schools", deps.Organizations)
	}
	if deps.Classroom != nil {
		mountGuarded(router, "/api/v1/classroom", deps.Classroom)
	}
	if deps.Parents != nil {
		mountGuarded(router, "/api/v1/parents", deps.Parents)
	}
	if deps.Taxonomy != nil {
		mountGuarded(router, "/api/v1/taxonomy", deps.Taxonomy)
	}
	if deps.Search != nil {
		mountGuarded(router, "/api/v1/search", deps.Search)
	}
	if deps.PublicArticles != nil {
		mountGuarded(router, "/api/v1/public/articles", deps.PublicArticles)
	}
	if deps.PublicMockExams != nil {
		handleGuarded(router, "/api/v1/public/mock-exams", deps.PublicMockExams)
	}
	if deps.NavigationPreferences != nil {
		handleGuarded(router, "/api/v1/learning/navigation-preferences", deps.NavigationPreferences)
	}
	if deps.LearningEvidence != nil {
		handleGuarded(router, "/api/v1/learning/evidence", deps.LearningEvidence)
	}
	if deps.QuestionBank != nil {
		mountGuarded(router, "/api/v1/questions", deps.QuestionBank)
	}
	if deps.Assessments != nil {
		mountGuarded(router, "/api/v1/assessments", deps.Assessments)
	}
	if deps.Quizzes != nil {
		mountGuarded(router, "/api/v1/quizzes", deps.Quizzes)
		mountGuarded(router, "/api/quizzes", deps.Quizzes)
	}
	if deps.AssessmentAttempts != nil {
		mountGuarded(router, "/api/v1/assessment-attempts", deps.AssessmentAttempts)
	}
	if deps.AssessmentAssignments != nil {
		mountGuarded(router, "/api/v1/assessment-assignments", deps.AssessmentAssignments)
	}
	if deps.AssessmentPlacements != nil {
		mountGuarded(router, "/api/v1/assessment-placements", deps.AssessmentPlacements)
	}
	if deps.AssessmentSessions != nil {
		mountGuarded(router, "/api/v1/assessment-sessions", deps.AssessmentSessions)
	}
	if deps.PublicAssessmentSessions != nil {
		mountGuarded(router, "/api/v1/public-assessments", deps.PublicAssessmentSessions)
	}
	if deps.Media != nil {
		mountGuarded(router, "/api/v1/media", deps.Media)
	}
	if deps.DevMedia != nil {
		mountGuarded(router, "/api/v1/dev-media", deps.DevMedia)
	}
	if deps.Courses != nil {
		mountGuarded(router, "/api/v1/courses", deps.Courses)
	}
	if deps.Lessons != nil {
		mountGuarded(router, "/api/v1/lessons", deps.Lessons)
	}
	if deps.Foundation != nil {
		mountGuarded(router, "/api/v1/foundation", deps.Foundation)
	}
	if deps.Library != nil {
		mountGuarded(router, "/api/v1/library", deps.Library)
	}
	if deps.ContentManagement != nil {
		mountGuarded(router, "/api/v1/content", deps.ContentManagement)
	}
	if deps.LearningSpaces != nil {
		mountGuarded(router, "/api/v1/learning-spaces", deps.LearningSpaces)
	}
	if deps.LearningReview != nil {
		mountGuarded(router, "/api/v1/review", deps.LearningReview)
	}
	if deps.Mastery != nil {
		mountGuarded(router, "/api/v1/mastery", deps.Mastery)
	}
	if deps.LearningProgress != nil {
		mountGuarded(router, "/api/v1/learning-progress", deps.LearningProgress)
	}
	if deps.SessionBookings != nil {
		mountGuarded(router, "/api/v1/session-bookings", deps.SessionBookings)
	}
	if deps.StudyPlans != nil {
		mountGuarded(router, "/api/v1/study-plans", deps.StudyPlans)
	}
	if deps.Interventions != nil {
		mountGuarded(router, "/api/v1/interventions", deps.Interventions)
	}
	if deps.Notifications != nil {
		mountGuarded(router, "/api/v1/notifications", deps.Notifications)
	}
	if deps.Reports != nil {
		mountGuarded(router, "/api/v1/reports", deps.Reports)
	}
	if deps.Operations != nil {
		mountGuarded(router, "/api/v1/operations", deps.Operations)
	}
	if deps.AI != nil {
		mountGuarded(router, "/api/v1/ai", deps.AI)
	}
	if deps.Commerce != nil {
		mountGuarded(router, "/api/v1/commerce", deps.Commerce)
	}
	if deps.Rewards != nil {
		mountGuarded(router, "/api/v1/rewards", deps.Rewards)
	}
	if deps.LegacySchoolAccess != nil {
		mountGuarded(router, "/api/school-access", deps.LegacySchoolAccess)
	}

	return &http.Server{
		Addr:              addr,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second, // AI_PROVIDER_CHAIN_TIMEOUT_MS must stay below this.
		IdleTimeout:       60 * time.Second,
		// Bound header memory per connection (Go default is 1MiB); session
		// cookies and proxy headers fit far below 64KiB.
		MaxHeaderBytes: 64 << 10,
	}
}

// mountGuarded mounts a domain handler behind the platform UUID guard:
// malformed id-like path/query identifiers are a 400 before the handler,
// its authentication, or any SQL uuid cast (which would be a 500). Every
// mount goes through here so a new domain router is guarded by
// construction, not by remembering per-route middleware.
func mountGuarded(router chi.Router, pattern string, handler http.Handler) {
	router.Mount(pattern, httpguard.GuardUUIDs(handler))
}

// handleGuarded is mountGuarded for exact-path endpoints: Handle, not
// Mount, so subpaths keep answering 404 instead of reaching the handler.
func handleGuarded(router chi.Router, pattern string, handler http.Handler) {
	router.Handle(pattern, httpguard.GuardUUIDs(handler))
}

// requestIDHeader echoes the request ID that middleware.RequestID stores in the
// request context, so clients can correlate a response with the server log line
// for the same request. It must run immediately after middleware.RequestID and
// before middleware that can answer without reaching the route (CORS preflight
// or recoverer), otherwise those responses would miss the header.
func requestIDHeader(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if requestID := middleware.GetReqID(r.Context()); requestID != "" {
			w.Header().Set(middleware.RequestIDHeader, requestID)
		}
		next.ServeHTTP(w, r)
	})
}

// defaultNoStore makes every API response uncacheable unless a handler
// explicitly opts into caching. Handlers run after this middleware and
// replace the header with Set when a response is public (catalog, taxonomy)
// or streaming (SSE no-cache), so the safe default only covers handlers
// that forget the header — previously those responses had no Cache-Control
// at all and browsers/shared caches could heuristically store authenticated
// JSON. It runs before Recoverer/CORS answers too, so early error and
// preflight responses carry it as well.
func defaultNoStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		next.ServeHTTP(w, r)
	})
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("X-Frame-Options", "DENY")
		header.Set("Referrer-Policy", "no-referrer")
		header.Set("Cross-Origin-Resource-Policy", "same-origin")
		header.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		// The API only emits JSON/CSV; it never renders documents, so the
		// strictest policy is safe here and blocks injected markup from loading.
		header.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
		if r.TLS != nil || strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")), "https") {
			header.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		next.ServeHTTP(w, r)
	})
}

// corsAllowList only reflects origins explicitly configured for the deployment.
// The public web app normally proxies /api through its own origin, so this is a
// narrow allowance for direct-origin tooling rather than a permissive wildcard.
func corsAllowList(rawOrigins string) func(http.Handler) http.Handler {
	allowed := make(map[string]struct{})
	for _, value := range strings.Split(rawOrigins, ",") {
		origin := strings.TrimRight(strings.TrimSpace(value), "/")
		if origin != "" {
			allowed[origin] = struct{}{}
		}
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := strings.TrimSpace(r.Header.Get("Origin"))
			normalized := strings.TrimRight(origin, "/")
			_, originAllowed := allowed[normalized]

			if origin != "" && originAllowed {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Credentials", "true")
				w.Header().Add("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Accept, Content-Type, X-CSRF-Token, X-Request-Id, X-Checkout-Key")
				w.Header().Set("Access-Control-Max-Age", "600")
			}

			if r.Method == http.MethodOptions {
				if origin != "" && !originAllowed {
					http.Error(w, "origin not allowed", http.StatusForbidden)
					return
				}
				w.WriteHeader(http.StatusNoContent)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func requestLogger(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			started := time.Now()
			next.ServeHTTP(w, r)
			path := r.URL.Path
			const certificatePrefix = "/api/v1/learning-progress/certificates/"
			if strings.HasPrefix(path, certificatePrefix) && path != certificatePrefix+"mine" {
				path = certificatePrefix + "{verificationCode}"
			}
			logger.Info(
				"http_request",
				"method", r.Method,
				"path", path,
				"request_id", middleware.GetReqID(r.Context()),
				"duration_ms", time.Since(started).Milliseconds(),
			)
		})
	}
}
