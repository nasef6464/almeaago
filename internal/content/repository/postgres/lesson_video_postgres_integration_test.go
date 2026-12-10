package postgres

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	content "github.com/nasef6464/almeaago/internal/content/domain"
)

// Run only against an explicitly named disposable, migrated local database.
// All fixtures and mutations use one transaction and are rolled back.
func TestDoc25LessonVideoAuthorityPostgres(t *testing.T) {
	dsn := strings.TrimSpace(os.Getenv("DOC25_TEST_DATABASE_URL"))
	if dsn == "" {
		t.Skip("set DOC25_TEST_DATABASE_URL to a migrated disposable local database")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal("invalid test database configuration")
	}
	host, name := cfg.ConnConfig.Host, strings.ToLower(cfg.ConnConfig.Database)
	if (host != "127.0.0.1" && host != "::1" && host != "localhost") ||
		(!strings.Contains(name, "_test") && !strings.Contains(name, "_e2e")) ||
		strings.Contains(name, "prod") || strings.Contains(name, "neon") {
		t.Fatal("refusing non-disposable or non-loopback database")
	}
	// Disable fallback connections, including any multi-host DSN.
	if len(cfg.ConnConfig.Fallbacks) != 0 {
		t.Fatal("use a single loopback host and explicit sslmode=disable")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())

	suffix := time.Now().UTC().Format("20060102150405.000000000")
	id := func(query string, args ...any) string {
		t.Helper()
		var result string
		if err := tx.QueryRow(ctx, query, args...).Scan(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	newUser := func(label string) string {
		return id("INSERT INTO users(name,email,password_hash) VALUES($1,$2,'synthetic-test-only') RETURNING id::text", label, "doc25-"+label+"-"+suffix+"@example.invalid")
	}
	owner, other, admin := newUser("owner"), newUser("other"), newUser("admin")
	exec("INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'teacher'),($2::uuid,'teacher'),($3::uuid,'admin')", owner, other, admin)
	path := id("INSERT INTO paths(code,name,status) VALUES($1,'Doc25 test','active') RETURNING id::text", "DOC25-"+suffix)
	subject := id("INSERT INTO subjects(path_id,code,name,status) VALUES($1::uuid,$2,'Doc25 test','active') RETURNING id::text", path, "DOC25-"+suffix)
	lesson := id("INSERT INTO lessons(path_id,subject_id,title,lesson_type,video_source) VALUES($1::uuid,$2::uuid,'Doc25 test','video','upload') RETURNING id::text", path, subject)
	newAsset := func(prefix, mime, status, public string) string {
		return id(`INSERT INTO assets(object_key,mime_type,status,public_url,size_bytes,created_by)
			VALUES($1,$2,$3,NULLIF($4,''),10,$5::uuid) RETURNING id::text`, prefix+"/"+suffix+"/"+mime, mime, status, public, owner)
	}
	video := newAsset("courses/videos/v1/valid", "video/mp4", "active", "")
	webm := newAsset("courses/videos/v1/webm", "video/webm", "active", "")
	pdf := newAsset("courses/documents/v1/pdf", "application/pdf", "active", "")
	publicVideo := newAsset("courses/videos/v1/public", "video/mp4", "active", "https://example.invalid/video")
	archived := newAsset("courses/videos/v1/archived", "video/mp4", "archived", "")
	wrongPrefix := newAsset("questions/v2/wrong", "video/mp4", "active", "")
	for _, tc := range []struct {
		name, actor string
		assets      []string
		want        bool
	}{
		{"owner", owner, []string{video}, true},
		{"webm", owner, []string{webm}, true},
		{"admin", admin, []string{video}, true},
		{"foreign", other, []string{video}, false},
		{"pdf", admin, []string{pdf}, false},
		{"public", admin, []string{publicVideo}, false},
		{"archived", admin, []string{archived}, false},
		{"wrong prefix", admin, []string{wrongPrefix}, false},
		{"multiple", owner, []string{video, webm}, false},
		{"empty draft", owner, nil, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := validateLessonVideoRefsTx(ctx, tx, tc.actor, content.LessonWrite{LessonType: content.LessonVideo, VideoSource: "upload", AssetIDs: tc.assets})
			if tc.want && err != nil || !tc.want && !errors.Is(err, content.ErrInvalidAsset) {
				t.Fatalf("want allowed=%v, got %v", tc.want, err)
			}
		})
	}
	// Test the actual link writer and the actual read predicate, not a stub.
	// Invalid historical links and mixed-purpose rows must not reach the signer.
	for _, tc := range []struct {
		name    string
		assets  []string
		purpose string
		want    bool
	}{
		{"one private video", []string{video}, "video", true},
		{"one private webm", []string{webm}, "video", true},
		{"wrong asset", []string{pdf}, "video", false},
		{"public URL", []string{publicVideo}, "video", false},
		{"archived", []string{archived}, "video", false},
		{"wrong prefix", []string{wrongPrefix}, "video", false},
		{"wrong purpose", []string{video}, "attachment", false},
		{"ambiguous links", []string{video, webm}, "video", false},
		{"unlinked draft", nil, "video", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if err := replaceLessonLinksTx(ctx, tx, lesson, nil, tc.assets, content.LessonVideo); err != nil {
				t.Fatal(err)
			}
			if tc.purpose != "video" {
				exec("UPDATE lesson_assets SET purpose=$2 WHERE lesson_id=$1::uuid", lesson, tc.purpose)
			}
			got, err := loadLearnerLessonVideoAssetIDs(ctx, tx, lesson)
			if tc.want {
				if err != nil || len(got) != 1 || got[0] != tc.assets[0] {
					t.Fatalf("expected exact private video ID, got %v %v", got, err)
				}
			} else if !errors.Is(err, content.ErrConflict) || len(got) != 0 {
				t.Fatalf("expected no signable ID, got %v %v", got, err)
			}
		})
	}
}
