package contenthttp

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func TestLiveLessonListPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires migrated test database")
	}
	ctx := t.Context()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	// One connection keeps the temporary fixtures private to this test.
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	const trainer = "37000000-0000-4000-8000-000000000001"
	_, err = db.Exec(ctx, `
CREATE TEMP TABLE lessons (LIKE public.lessons INCLUDING DEFAULTS);
CREATE TEMP TABLE paths AS SELECT uuidv7() id,'active'::text status;
CREATE TEMP TABLE content_trainer_subject_scopes (LIKE public.content_trainer_subject_scopes);
CREATE TEMP TABLE content_trainer_path_scopes AS SELECT '`+trainer+`'::uuid user_id,id path_id FROM paths;
INSERT INTO pg_temp.lessons(path_id,subject_id,title,lesson_type,owner_user_id,assigned_teacher_id,updated_at)
SELECT CASE WHEN n=8 THEN uuidv7() ELSE path_id END,uuidv7(),
CASE WHEN n=6 THEN 'Other' ELSE 'Group '||n END,kind,
CASE WHEN n NOT IN (5,7) THEN user_id END,CASE WHEN n=5 THEN user_id END,
now()-n*interval '1 minute'
FROM content_trainer_path_scopes CROSS JOIN unnest(ARRAY['text','zoom','teams','live_youtube','google_meet','zoom','teams','zoom']) WITH ORDINALITY AS fixture(kind,n);`)
	if err != nil {
		t.Fatal(err)
	}
	user := identity.User{ID: trainer, Roles: []identity.Role{identity.RoleTeacher}}
	handler := NewLessons(contentapp.NewService(contentpg.New(db, nil)), authStub{auth: identityapp.Authenticated{User: user}})
	for _, tc := range []struct {
		query  string
		titles []string
		more   bool
	}{
		{"page=1", []string{"Group 1", "Group 2"}, true},
		{"lessonType=live&search=group&page=1", []string{"Group 2", "Group 3"}, true},
		{"lessonType=live&search=group&page=2", []string{"Group 4", "Group 5"}, false},
		{"lessonType=live&search=group&page=3", nil, false},
		{"lessonType=live&search=other", []string{"Other"}, false},
	} {
		t.Run(tc.query, func(t *testing.T) {
			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/?limit=2&"+tc.query, nil)
			handler.ServeHTTP(w, req)
			if w.Code != http.StatusOK {
				t.Fatalf("HTTP %d: %s", w.Code, w.Body.String())
			}
			var page struct {
				LessonType string
				Items      []struct{ Title string }
				HasMore    bool
			}
			if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
				t.Fatal(err)
			}
			if page.LessonType != req.URL.Query().Get("lessonType") {
				t.Fatalf("filter marker=%q", page.LessonType)
			}
			var titles []string
			for _, item := range page.Items {
				titles = append(titles, item.Title)
			}
			if !slices.Equal(titles, tc.titles) || page.HasMore != tc.more {
				t.Fatalf("got titles=%v more=%t; want %v more=%t", titles, page.HasMore, tc.titles, tc.more)
			}
		})
	}
}

func TestLiveLessonListRejectsUnknownFilter(t *testing.T) {
	user := identity.User{ID: "trainer", Roles: []identity.Role{identity.RoleTeacher}}
	handler := NewLessons(contentapp.NewService(nil), authStub{auth: identityapp.Authenticated{User: user}})
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/?lessonType=unknown", nil))
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected invalid lesson filter to return 400, got %d", w.Code)
	}
}
