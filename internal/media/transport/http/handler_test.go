package mediahttp

import (
	"context"
	"encoding/json"
	"errors"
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

type authStub struct {
	auth    identityapp.Authenticated
	authErr error
	csrfErr error
}

func (a authStub) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return a.auth, a.authErr
}

func (a authStub) VerifyCSRF(identityapp.Authenticated, string) error {
	return a.csrfErr
}

type repoStub struct {
	asset media.Asset
}

func (r *repoStub) FindLiveBySHA(context.Context, string) (media.Asset, error) {
	return media.Asset{}, media.ErrNotFound
}

func (r *repoStub) Reserve(_ context.Context, actor string, request media.ReserveRequest) (media.Asset, error) {
	r.asset = media.Asset{
		ID: "asset-1", ObjectKey: request.ObjectKey, PublicURL: request.PublicURL,
		MimeType: request.MimeType, SizeBytes: request.SizeBytes, SHA256: request.SHA256,
		Status: media.StatusPendingUpload, CreatedBy: actor,
	}
	return r.asset, nil
}

func (r *repoStub) RefreshPending(context.Context, string, string, time.Time) (media.Asset, error) {
	return r.asset, nil
}

func (r *repoStub) Get(context.Context, string) (media.Asset, error) {
	if r.asset.ID == "" {
		return media.Asset{}, media.ErrNotFound
	}
	return r.asset, nil
}

func (r *repoStub) Activate(context.Context, string, string, media.ObjectInfo) (media.Asset, error) {
	r.asset.Status = media.StatusActive
	return r.asset, nil
}

type providerStub struct{}

type signedFormProviderStub struct{ providerStub }

func (signedFormProviderStub) PresignPut(key, mimeType, sha256 string, expires time.Duration) (media.UploadTarget, error) {
	return media.UploadTarget{
		URL: "https://api.cloudinary.com/v1_1/staging/image/upload", Method: "POST",
		FormFields: map[string]string{"signature": "fake-signature", "public_id": "test/asset", "api_key": "public-test-key"},
		ExpiresAt:  time.Now().Add(expires),
	}, nil
}

func TestPresignExposesCloudinaryPOSTFormWithoutLeakingSecret(t *testing.T) {
	service := mediaapp.NewService(&repoStub{}, signedFormProviderStub{}, 1024*1024, 15*time.Minute)
	handler := New(service, authStub{auth: adminAuth()})
	body := `{"kind":"question_image","questionCode":"Q-1","sha256":"` + strings.Repeat("f", 64) + `","mimeType":"image/webp","sizeBytes":100}`
	req := httptest.NewRequest(http.MethodPost, "/uploads/presign", strings.NewReader(body))
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("presign response: %d %s", rec.Code, rec.Body.String())
	}
	var result struct {
		Upload struct {
			Method     string            `json:"method"`
			FormFields map[string]string `json:"formFields"`
		} `json:"upload"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Upload.Method != http.MethodPost || result.Upload.FormFields["public_id"] != "test/asset" || result.Upload.FormFields["signature"] != "fake-signature" {
		t.Fatalf("signed form omitted: %+v", result)
	}
	if strings.Contains(rec.Body.String(), "api_secret") {
		t.Fatal("must not expose API secret")
	}
}

func (providerStub) Available() bool { return true }

func (providerStub) PresignPut(key, mimeType, sha256 string, expires time.Duration) (media.UploadTarget, error) {
	return media.UploadTarget{
		URL:       "https://upload.example/" + key,
		Headers:   map[string]string{"Content-Type": mimeType, "x-amz-meta-sha256": sha256},
		ExpiresAt: time.Now().Add(expires),
	}, nil
}

func (providerStub) Head(context.Context, string) (media.ObjectInfo, error) {
	return media.ObjectInfo{}, nil
}

func (providerStub) PublicURL(key string) string { return "https://cdn.example/" + key }

func adminAuth() identityapp.Authenticated {
	return identityapp.Authenticated{User: identity.User{
		ID:    "11111111-1111-7111-8111-111111111111",
		Roles: []identity.Role{identity.RoleAdmin},
	}}
}

func TestPresignRequiresCSRF(t *testing.T) {
	service := mediaapp.NewService(&repoStub{}, providerStub{}, 1024*1024, 15*time.Minute)
	handler := New(service, authStub{auth: adminAuth(), csrfErr: errors.New("bad csrf")})
	body := `{"kind":"question_image","questionCode":"Q-1","sha256":"` + strings.Repeat("a", 64) + `","mimeType":"image/webp","sizeBytes":100}`
	request := httptest.NewRequest(http.MethodPost, "/uploads/presign", strings.NewReader(body))
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d body=%s", response.Code, response.Body.String())
	}
}

func TestPresignReturnsDirectUploadMetadataOnly(t *testing.T) {
	service := mediaapp.NewService(&repoStub{}, providerStub{}, 1024*1024, 15*time.Minute)
	handler := New(service, authStub{auth: adminAuth()})
	body := `{"kind":"question_image","questionCode":"Q-1","sha256":"` + strings.Repeat("b", 64) + `","mimeType":"image/webp","sizeBytes":100}`
	request := httptest.NewRequest(http.MethodPost, "/uploads/presign", strings.NewReader(body))
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d body=%s", response.Code, response.Body.String())
	}
	got := response.Body.String()
	for _, fragment := range []string{`"uploadRequired":true`, `"mimeType":"image/webp"`, `"sizeBytes":100`, `"url":"https://upload.example/questions/v2/Q-1/`} {
		if !strings.Contains(got, fragment) {
			t.Fatalf("missing %s in %s", fragment, got)
		}
	}
	if strings.Contains(got, "R2_SECRET_ACCESS_KEY") || strings.Contains(got, "objectKey") {
		t.Fatalf("internal provider data leaked: %s", got)
	}
}

func TestStudentMediaGetReturnsActiveImageMetadataWithoutCSRF(t *testing.T) {
	repo := &repoStub{asset: media.Asset{
		ID: "asset-1", Status: media.StatusActive, MimeType: "image/png",
		PublicURL: "https://cdn.example/questions/v2/Q-1/image.png",
		CreatedBy: adminAuth().User.ID,
	}}
	service := mediaapp.NewService(repo, providerStub{}, 1024*1024, 15*time.Minute)
	student := identityapp.Authenticated{User: identity.User{
		ID: "student-1", Roles: []identity.Role{identity.RoleStudent},
	}}
	handler := New(service, authStub{auth: student})
	request := httptest.NewRequest(http.MethodGet, "/assets/asset-1", nil)
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("expected 200 for active student media, got %d body=%s", response.Code, response.Body.String())
	}
	for _, part := range []string{`"id":"asset-1"`, `"status":"active"`, `"publicUrl":"https://cdn.example/questions/v2/Q-1/image.png"`} {
		if !strings.Contains(response.Body.String(), part) {
			t.Fatalf("missing %s in %s", part, response.Body.String())
		}
	}
}

func TestStudentMediaGetHidesPendingImage(t *testing.T) {
	repo := &repoStub{asset: media.Asset{
		ID: "asset-pending", Status: media.StatusPendingUpload, MimeType: "image/png",
		CreatedBy: adminAuth().User.ID,
	}}
	service := mediaapp.NewService(repo, providerStub{}, 1024*1024, 15*time.Minute)
	student := identityapp.Authenticated{User: identity.User{
		ID: "student-1", Roles: []identity.Role{identity.RoleStudent},
	}}
	handler := New(service, authStub{auth: student})
	request := httptest.NewRequest(http.MethodGet, "/assets/asset-pending", nil)
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for pending student media, got %d body=%s", response.Code, response.Body.String())
	}
}

func TestPresignSharedFigureHTTPPolicy(t *testing.T) {
	teacher := identityapp.Authenticated{User: identity.User{
		ID:    "22222222-2222-7222-8222-222222222222",
		Roles: []identity.Role{identity.RoleTeacher},
	}}
	student := identityapp.Authenticated{User: identity.User{
		ID:    "33333333-3333-7333-8333-333333333333",
		Roles: []identity.Role{identity.RoleStudent},
	}}
	sha := strings.Repeat("c", 64)

	t.Run("accepts webp without questionCode", func(t *testing.T) {
		service := mediaapp.NewService(&repoStub{}, providerStub{}, 1024*1024, 15*time.Minute)
		handler := New(service, authStub{auth: teacher})
		body := `{"kind":"question_shared_figure","sha256":"` + sha + `","mimeType":"image/webp","sizeBytes":2048}`
		request := httptest.NewRequest(http.MethodPost, "/uploads/presign", strings.NewReader(body))
		response := httptest.NewRecorder()

		handler.ServeHTTP(response, request)

		if response.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d body=%s", response.Code, response.Body.String())
		}
		got := response.Body.String()
		for _, fragment := range []string{
			`"uploadRequired":true`,
			`"url":"https://upload.example/questions/shared/v1/` + sha + `.webp"`,
			`"publicUrl":"https://cdn.example/questions/shared/v1/` + sha + `.webp"`,
		} {
			if !strings.Contains(got, fragment) {
				t.Fatalf("missing %s in %s", fragment, got)
			}
		}
	})

	t.Run("rejects raw SVG and oversized payload with 400", func(t *testing.T) {
		service := mediaapp.NewService(&repoStub{}, providerStub{}, 1024, 15*time.Minute)
		handler := New(service, authStub{auth: teacher})

		for _, body := range []string{
			`{"kind":"question_shared_figure","sha256":"` + sha + `","mimeType":"image/svg+xml","sizeBytes":256}`,
			`{"kind":"question_shared_figure","sha256":"` + sha + `","mimeType":"image/webp","sizeBytes":2048}`,
		} {
			request := httptest.NewRequest(http.MethodPost, "/uploads/presign", strings.NewReader(body))
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusBadRequest {
				t.Fatalf("expected 400 for %s, got %d body=%s", body, response.Code, response.Body.String())
			}
		}
	})

	t.Run("rejects non-staff and missing CSRF with 403", func(t *testing.T) {
		service := mediaapp.NewService(&repoStub{}, providerStub{}, 1024*1024, 15*time.Minute)
		body := `{"kind":"question_shared_figure","sha256":"` + sha + `","mimeType":"image/webp","sizeBytes":256}`

		for _, auth := range []authStub{
			{auth: student},
			{auth: teacher, csrfErr: errors.New("bad csrf")},
		} {
			handler := New(service, auth)
			request := httptest.NewRequest(http.MethodPost, "/uploads/presign", strings.NewReader(body))
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusForbidden {
				t.Fatalf("expected 403, got %d body=%s", response.Code, response.Body.String())
			}
		}
	})
}
