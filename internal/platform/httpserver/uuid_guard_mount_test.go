package httpserver

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
)

// Every domain mount sits behind the UUID guard: a malformed identifier is
// a 400 at the platform edge, before the domain handler (and its SQL uuid
// casts, which would answer 500). Exact-path endpoints keep 404 on
// subpaths.
func TestMountsGuardMalformedUUIDs(t *testing.T) {
	reached := false
	taxonomy := chi.NewRouter()
	taxonomy.Patch("/admin/paths/{id}", func(w http.ResponseWriter, _ *http.Request) {
		reached = true
		w.WriteHeader(http.StatusOK)
	})
	deps := Dependencies{
		Logger:   slog.New(slog.NewTextHandler(io.Discard, nil)),
		Taxonomy: taxonomy,
		PublicMockExams: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusOK)
		}),
	}
	server := New(":0", deps)

	rec := httptest.NewRecorder()
	server.Handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPatch, "/api/v1/taxonomy/admin/paths/not-a-uuid", nil))
	if rec.Code != http.StatusBadRequest || reached {
		t.Fatalf("malformed id: code=%d reached=%v, want 400 before handler", rec.Code, reached)
	}

	rec = httptest.NewRecorder()
	server.Handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPatch, "/api/v1/taxonomy/admin/paths/a0000000-0000-7000-8000-000000000123", nil))
	if rec.Code != http.StatusOK || !reached {
		t.Fatalf("valid id: code=%d reached=%v, want handler", rec.Code, reached)
	}

	rec = httptest.NewRecorder()
	server.Handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/public/mock-exams/extra", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("exact endpoint subpath: code=%d, want 404", rec.Code)
	}
}

// Guarded mounts must stay traversable: chi.Walk (the OpenAPI coverage
// gate) has to see the domain routes, not one opaque wildcard per mount.
func TestGuardedMountsAreWalkable(t *testing.T) {
	taxonomy := chi.NewRouter()
	taxonomy.Patch("/admin/paths/{id}", func(w http.ResponseWriter, _ *http.Request) {})
	taxonomy.Get("/paths", func(w http.ResponseWriter, _ *http.Request) {})
	server := New(":0", Dependencies{
		Logger:   slog.New(slog.NewTextHandler(io.Discard, nil)),
		Taxonomy: taxonomy,
	})
	seen := map[string]bool{}
	err := chi.Walk(server.Handler.(chi.Routes), func(method, path string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		seen[method+" "+path] = true
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		"PATCH /api/v1/taxonomy/admin/paths/{id}",
		"GET /api/v1/taxonomy/paths",
	} {
		if !seen[want] {
			t.Fatalf("Walk missed %q; saw %v", want, seen)
		}
	}
	if seen["GET /api/v1/taxonomy/*"] {
		t.Fatalf("Walk still sees the opaque mount wildcard: %v", seen)
	}
}
