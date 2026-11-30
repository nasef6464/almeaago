package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func TestAnnouncementAdsPostgresIntegration(t *testing.T) {
	dsn := os.Getenv("CONTENT_TEST_DATABASE_URL")
	if dsn == "" {
		dsn = os.Getenv("DATABASE_URL")
	}
	if dsn == "" {
		t.Skip("CONTENT_TEST_DATABASE_URL or DATABASE_URL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	var adminID string
	err = db.QueryRow(ctx, `
		INSERT INTO users(name,email,password_hash)
		VALUES('مدير إعلانات',$1,'hash')
		RETURNING id::text
	`, "ads-admin-"+time.Now().Format("20060102150405.000000000")+"@example.invalid").Scan(&adminID)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(context.Background(), `DELETE FROM users WHERE id=$1::uuid`, adminID)
	})

	repo := New(db, nil)
	svc := contentapp.NewAnnouncementService(repo)
	admin := identity.User{ID: adminID, Roles: []identity.Role{identity.RoleAdmin}}

	past := time.Now().Add(-time.Hour).UnixMilli()
	future := time.Now().Add(time.Hour).UnixMilli()
	active := true
	prio := 2
	created, err := svc.Create(ctx, admin, content.AnnouncementAdCreate{
		Title:       "إعلان اختباري حي",
		Body:        "تفاصيل الإعلان",
		CTALabel:    "التسجيل",
		CTAURL:      "/pricing",
		Audience:    "student",
		DisplayMode: "modal",
		Frequency:   "session",
		ImageFit:    "cover",
		IsActive:    &active,
		Priority:    &prio,
		StartsAt:    &past,
		EndsAt:      &future,
	})
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}
	t.Cleanup(func() {
		_ = svc.Delete(context.Background(), admin, created.ID)
	})

	pubList, err := svc.ListPublic(ctx)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, ad := range pubList {
		if ad.ID == created.ID {
			found = true
		}
	}
	if !found {
		t.Fatalf("expected created ad %s in public list: %+v", created.ID, pubList)
	}

	// Partial PATCH: pause ad, verify title preserved and omitted from public list
	inactive := false
	updated, err := svc.Update(ctx, admin, created.ID, content.AnnouncementAdPatch{IsActive: &inactive})
	if err != nil {
		t.Fatalf("patch failed: %v", err)
	}
	if updated.Title != "إعلان اختباري حي" || updated.IsActive {
		t.Fatalf("unexpected updated ad: %+v", updated)
	}
	pubAfterPause, err := svc.ListPublic(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, ad := range pubAfterPause {
		if ad.ID == created.ID {
			t.Fatalf("paused ad leaked into public list")
		}
	}

	if err := svc.Delete(ctx, admin, created.ID); err != nil {
		t.Fatalf("delete failed: %v", err)
	}
	allAfterDelete, err := svc.ListAdmin(ctx, admin)
	if err != nil {
		t.Fatal(err)
	}
	for _, ad := range allAfterDelete {
		if ad.ID == created.ID {
			t.Fatalf("deleted ad still present in admin list")
		}
	}
}
