package mediahttp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

type draftSignedGetProvider struct {
	providerStub
	reads int
}

func (p *draftSignedGetProvider) PresignGet(key string, ttl time.Duration) (string, error) {
	p.reads++
	return "https://private-objects.example/" + key + "?test=redirect", nil
}

func TestDraftFigureHTTPNeverRedirectsBeforePublicationExceptForAdmin(t *testing.T) {
	const id = "11111111-2222-7333-8444-555555555555"
	r := &repoStub{asset: media.Asset{ID: id, ObjectKey: media.DraftFigurePrefix + "figure.webp", Status: media.StatusActive}}
	pro := &draftSignedGetProvider{}
	s := mediaapp.NewService(r, pro, 1024, time.Minute)
	probe := func(auth Authenticator, token bool, status int) {
		req := httptest.NewRequest(http.MethodGet, "/question-figures/"+id, nil)
		if token {
			req.Header.Set("Authorization", "Bearer fixture")
		}
		rec := httptest.NewRecorder()
		New(s, auth).ServeHTTP(rec, req)
		if rec.Code != status || rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("preview/release status %d, wanted %d (cache %s)", rec.Code, status, rec.Header().Get("Cache-Control"))
		}
		if status == http.StatusFound && !strings.HasPrefix(rec.Header().Get("Location"), "https://private-objects.example/") {
			t.Fatal("signed location missing")
		}
		if status != http.StatusFound && rec.Header().Get("Location") != "" {
			t.Fatal("private target disclosed")
		}
	}
	learner := authStub{auth: identityapp.Authenticated{User: identity.User{ID: "student", Roles: []identity.Role{identity.RoleStudent}}}}
	probe(nil, false, http.StatusNotFound)
	probe(learner, true, http.StatusNotFound)
	probe(authStub{auth: adminAuth()}, true, http.StatusFound)
	r.asset.PublicURL = media.DraftFigurePath(id)
	probe(nil, false, http.StatusFound)
	probe(learner, true, http.StatusFound)
	if pro.reads != 3 {
		t.Fatalf("unexpected signature count %d", pro.reads)
	}
}
