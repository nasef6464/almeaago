package application

import (
	"context"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type announcementCaptureRepo struct {
	created content.AnnouncementAd
}

func (r *announcementCaptureRepo) ListPublicAnnouncementAds(context.Context) ([]content.AnnouncementAd, error) {
	return nil, nil
}
func (r *announcementCaptureRepo) ListAllAnnouncementAds(context.Context) ([]content.AnnouncementAd, error) {
	return nil, nil
}
func (r *announcementCaptureRepo) CreateAnnouncementAd(_ context.Context, _ string, ad content.AnnouncementAd) (content.AnnouncementAd, error) {
	r.created = ad
	return ad, nil
}
func (r *announcementCaptureRepo) UpdateAnnouncementAd(context.Context, string, string, content.AnnouncementAdPatch) (content.AnnouncementAd, error) {
	return content.AnnouncementAd{}, nil
}
func (r *announcementCaptureRepo) DeleteAnnouncementAd(context.Context, string, string) error {
	return nil
}

// Regression: creating an announcement without an explicit isActive must not
// publish it immediately; activation is an explicit admin decision.
func TestAnnouncementCreateDefaultsToInactive(t *testing.T) {
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	active, inactive := true, false
	cases := []struct {
		name string
		in   *bool
		want bool
	}{
		{"omitted isActive", nil, false},
		{"explicit true", &active, true},
		{"explicit false", &inactive, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo := &announcementCaptureRepo{}
			svc := NewAnnouncementService(repo)
			created, err := svc.Create(context.Background(), admin, content.AnnouncementAdCreate{
				Title:    "إعلان",
				IsActive: tc.in,
			})
			if err != nil {
				t.Fatalf("create: %v", err)
			}
			if created.IsActive != tc.want || repo.created.IsActive != tc.want {
				t.Fatalf("IsActive = %v (stored %v), want %v", created.IsActive, repo.created.IsActive, tc.want)
			}
		})
	}
}
