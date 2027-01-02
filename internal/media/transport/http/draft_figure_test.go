package mediahttp

import (
	"context"
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"

	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	media "github.com/nasef6464/almeaago/internal/media/domain"
)

type draftByteProvider struct {
	providerStub
	reads   int
	lastKey string
}

func (*draftByteProvider) PutDraftFigureOnce(context.Context, string, []byte) error { return nil }

func (p *draftByteProvider) ReadDraftFigure(_ context.Context, key string, _ int64) ([]byte, error) {
	p.reads++
	p.lastKey = key
	return []byte("synthetic-webp-bytes"), nil
}

type resolvableDraftRepo struct{ repoStub }

const draftBackingKey = "question-drafts/figures/v1/synthetic-original.webp"

func (*resolvableDraftRepo) ResolveDraftFigureStorageKey(_ context.Context, _ media.Asset) (string, error) {
	return draftBackingKey, nil
}

func TestDraftFigureHTTPDoesNotDiscloseAStorageURL(t *testing.T) {
	const id = "11111111-2222-7333-8444-555555555555"
	verified := time.Now()
	r := &resolvableDraftRepo{repoStub{asset: media.Asset{ID: id, ObjectKey: media.DraftFigurePrefix + "figure.webp", Status: media.StatusActive, VerifiedAt: &verified, SizeBytes: int64(len("synthetic-webp-bytes")), SHA256: fmt.Sprintf("%x", sha256.Sum256([]byte("synthetic-webp-bytes")))}}}
	pro := &draftByteProvider{}
	s := mediaapp.NewService(r, pro, 1024, time.Minute)
	probe := func(auth Authenticator, token bool, status int) {
		req := httptest.NewRequest(http.MethodGet, "/question-figures/"+id, nil)
		if token {
			req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "fixture"})
		}
		rec := httptest.NewRecorder()
		New(s, auth).ServeHTTP(rec, req)
		if rec.Code != status || rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("preview/release status %d, wanted %d (cache %s)", rec.Code, status, rec.Header().Get("Cache-Control"))
		}
		if status == http.StatusOK && (rec.Body.String() != "synthetic-webp-bytes" || rec.Header().Get("Content-Type") != "image/webp") {
			t.Fatal("preview must stream image bytes")
		}
		if status == http.StatusOK && (rec.Header().Get("X-Content-Type-Options") != "nosniff" ||
			rec.Header().Get("Content-Security-Policy") != "default-src 'none'; sandbox" ||
			rec.Header().Get("Cross-Origin-Resource-Policy") != "same-origin") {
			t.Fatal("raw verified bytes must be isolated as a same-origin, sandboxed image response")
		}
		if rec.Header().Get("Location") != "" {
			t.Fatal("private target disclosed")
		}
	}
	learner := authStub{auth: identityapp.Authenticated{User: identity.User{ID: "student", Roles: []identity.Role{identity.RoleStudent}}}}
	probe(nil, false, http.StatusNotFound)
	probe(learner, true, http.StatusNotFound)
	for _, test := range []struct {
		site   string
		cookie bool
	}{{"cross-site", true}, {"same-origin", false}} {
		req := httptest.NewRequest(http.MethodGet, "/question-figures/"+id, nil)
		req.Header.Set("Sec-Fetch-Site", test.site)
		if test.cookie {
			req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "fixture"})
		} else {
			req.Header.Set("Authorization", "Bearer fixture")
		}
		rec := httptest.NewRecorder()
		New(s, authStub{auth: adminAuth()}).ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound || rec.Header().Get("Location") != "" || pro.reads != 0 {
			t.Fatal("draft preview needs a same-origin admin cookie")
		}
	}
	probe(authStub{auth: adminAuth()}, true, http.StatusOK)
	r.asset.PublicURL = media.DraftFigurePath(id)
	probe(nil, false, http.StatusOK)
	probe(learner, true, http.StatusOK)
	if pro.reads != 3 || pro.lastKey != draftBackingKey {
		t.Fatalf("unexpected signature count %d", pro.reads)
	}
}

func TestPresentAssetDraftFigurePathAndPrivateBlanking(t *testing.T) {
	const id = "11111111-2222-7333-8444-555555555555"
	cases := []struct {
		name  string
		asset media.Asset
		want  string
	}{
		{"active draft figure gets gated preview path", media.Asset{ID: id, ObjectKey: media.DraftFigurePrefix + "q/2/abc.webp", Status: media.StatusActive}, media.DraftFigurePath(id)},
		{"pending draft figure stays hidden", media.Asset{ID: id, ObjectKey: media.DraftFigurePrefix + "q/2/abc.webp", Status: media.StatusPendingUpload, PublicURL: "https://example.invalid/x"}, ""},
		{"quarantine stays hidden", media.Asset{ID: id, ObjectKey: media.QuarantinePrefix + "abc", Status: media.StatusActive, PublicURL: "https://example.invalid/x"}, ""},
		{"library document stays hidden", media.Asset{ID: id, ObjectKey: "library/documents/abc.pdf", Status: media.StatusActive, PublicURL: "https://example.invalid/x"}, ""},
		{"public asset unchanged", media.Asset{ID: id, ObjectKey: "courses/images/abc.webp", Status: media.StatusActive, PublicURL: "https://example.invalid/x"}, "https://example.invalid/x"},
	}
	for _, tc := range cases {
		if got := presentAsset(tc.asset)["publicUrl"]; got != tc.want {
			t.Errorf("%s: publicUrl=%v want %q", tc.name, got, tc.want)
		}
	}
}
