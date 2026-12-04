package contenthttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type announcementMemRepo struct {
	items []content.AnnouncementAd
}

func (m *announcementMemRepo) ListPublicAnnouncementAds(context.Context) ([]content.AnnouncementAd, error) {
	out := []content.AnnouncementAd{}
	for _, ad := range m.items {
		if ad.IsActive {
			out = append(out, ad)
		}
	}
	return out, nil
}

func (m *announcementMemRepo) ListAllAnnouncementAds(context.Context) ([]content.AnnouncementAd, error) {
	return append([]content.AnnouncementAd(nil), m.items...), nil
}

func (m *announcementMemRepo) CreateAnnouncementAd(_ context.Context, _ string, ad content.AnnouncementAd) (content.AnnouncementAd, error) {
	ad.ID = "01950000-0000-7000-8000-000000000001"
	ad.CreatedAt = 1700000000000
	ad.UpdatedAt = 1700000000000
	m.items = append([]content.AnnouncementAd{ad}, m.items...)
	return ad, nil
}

func (m *announcementMemRepo) UpdateAnnouncementAd(_ context.Context, _ string, id string, patch content.AnnouncementAdPatch) (content.AnnouncementAd, error) {
	for i := range m.items {
		if m.items[i].ID == id {
			if patch.Title != nil {
				m.items[i].Title = *patch.Title
			}
			if patch.IsActive != nil {
				m.items[i].IsActive = *patch.IsActive
			}
			m.items[i].UpdatedAt = 1700000001000
			return m.items[i], nil
		}
	}
	return content.AnnouncementAd{}, content.ErrNotFound
}

func (m *announcementMemRepo) DeleteAnnouncementAd(_ context.Context, _ string, id string) error {
	for i := range m.items {
		if m.items[i].ID == id {
			m.items = append(m.items[:i], m.items[i+1:]...)
			return nil
		}
	}
	return content.ErrNotFound
}

type announcementAuthStub struct {
	user    identity.User
	authErr error
	csrfErr error
}

func (s announcementAuthStub) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	if s.authErr != nil {
		return identityapp.Authenticated{}, s.authErr
	}
	return identityapp.Authenticated{User: s.user}, nil
}

func (s announcementAuthStub) VerifyCSRF(identityapp.Authenticated, string) error {
	return s.csrfErr
}

func TestAnnouncementAdsHTTPContractAndRBAC(t *testing.T) {
	repo := &announcementMemRepo{
		items: []content.AnnouncementAd{
			{ID: "01950000-0000-7000-8000-000000000099", Title: "إعلان منشور", Audience: "all", DisplayMode: "modal", Frequency: "session", ImageFit: "cover", IsActive: true, Priority: 5},
			{ID: "01950000-0000-7000-8000-000000000098", Title: "إعلان مخفي", Audience: "all", DisplayMode: "modal", Frequency: "session", ImageFit: "cover", IsActive: false, Priority: 10},
		},
	}
	svc := contentapp.NewAnnouncementService(repo)

	// 1. Public GET returns active ads only
	guestHandler := NewManagementWithAnnouncements(nil, announcementAuthStub{authErr: errors.New("unauth")}, nil, nil, nil, svc)
	rec := httptest.NewRecorder()
	guestHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/public-announcement-ads", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("public GET expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var pubOut struct {
		AnnouncementAds []content.AnnouncementAd `json:"announcementAds"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &pubOut); err != nil {
		t.Fatal(err)
	}
	if len(pubOut.AnnouncementAds) != 1 || pubOut.AnnouncementAds[0].Title != "إعلان منشور" {
		t.Fatalf("unexpected public ads: %+v", pubOut.AnnouncementAds)
	}

	// 2. Unauth admin list returns 401
	rec = httptest.NewRecorder()
	guestHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/announcement-ads", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth admin GET expected 401, got %d", rec.Code)
	}

	// 3. Non-admin student returns 403
	studentHandler := NewManagementWithAnnouncements(nil, announcementAuthStub{
		user: identity.User{ID: "s1", Roles: []identity.Role{identity.RoleStudent}},
	}, nil, nil, nil, svc)
	rec = httptest.NewRecorder()
	studentHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/announcement-ads", nil))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("student admin GET expected 403, got %d", rec.Code)
	}

	// 4. Admin missing CSRF returns 403
	badCSRFHandler := NewManagementWithAnnouncements(nil, announcementAuthStub{
		user:    identity.User{ID: "a1", Roles: []identity.Role{identity.RoleAdmin}},
		csrfErr: errors.New("bad csrf"),
	}, nil, nil, nil, svc)
	rec = httptest.NewRecorder()
	badCSRFHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/announcement-ads", strings.NewReader(`{"title":"اختبار"}`)))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("bad csrf POST expected 403, got %d", rec.Code)
	}

	// 5. Admin rejects unsafe URLs & unknown fields
	adminHandler := NewManagementWithAnnouncements(nil, announcementAuthStub{
		user: identity.User{ID: "a1", Roles: []identity.Role{identity.RoleAdmin}},
	}, nil, nil, nil, svc)
	rec = httptest.NewRecorder()
	adminHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/announcement-ads", strings.NewReader(`{"title":"اختبار","ctaUrl":"javascript:alert(1)"}`)))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("javascript ctaUrl expected 400, got %d: %s", rec.Code, rec.Body.String())
	}
	rec = httptest.NewRecorder()
	adminHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/announcement-ads", strings.NewReader(`{"title":"اختبار","imageUrl":"data:text/html,<script>"}`)))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("data:text/html imageUrl expected 400, got %d: %s", rec.Code, rec.Body.String())
	}
	rec = httptest.NewRecorder()
	adminHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/announcement-ads", strings.NewReader(`{"title":"اختبار","unknownField":true}`)))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("unknown field expected 400, got %d", rec.Code)
	}

	// 6. Admin CRUD roundtrip
	rec = httptest.NewRecorder()
	adminHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/announcement-ads", strings.NewReader(`{"title":"عرض خاص","ctaUrl":"/pricing","audience":"student","displayMode":"top-banner","priority":1}`)))
	if rec.Code != http.StatusCreated {
		t.Fatalf("admin POST expected 201, got %d: %s", rec.Code, rec.Body.String())
	}
	var created struct {
		AnnouncementAd content.AnnouncementAd `json:"announcementAd"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if created.AnnouncementAd.ID == "" || created.AnnouncementAd.Title != "عرض خاص" {
		t.Fatalf("unexpected created ad: %+v", created.AnnouncementAd)
	}

	rec = httptest.NewRecorder()
	adminHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodPatch, "/announcement-ads/"+created.AnnouncementAd.ID, strings.NewReader(`{"title":"عرض محدث"}`)))
	if rec.Code != http.StatusOK {
		t.Fatalf("admin PATCH expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	rec = httptest.NewRecorder()
	adminHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodDelete, "/announcement-ads/"+created.AnnouncementAd.ID, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("admin DELETE expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	rec = httptest.NewRecorder()
	adminHandler.ServeHTTP(rec, httptest.NewRequest(http.MethodDelete, "/announcement-ads/"+created.AnnouncementAd.ID, nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("second DELETE expected 404, got %d", rec.Code)
	}
}
