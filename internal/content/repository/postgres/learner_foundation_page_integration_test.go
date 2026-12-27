package postgres

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	contenthttp "github.com/nasef6464/almeaago/internal/content/transport/http"
)

func TestLearnerFoundationPaginationPostgres(t *testing.T) {
	dsn := os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable local PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	config.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.Exec(ctx, `
CREATE TEMP TABLE paths(id uuid,parent_path_id uuid,status text,presentation jsonb);
CREATE TEMP TABLE levels(id uuid,path_id uuid,status text,presentation jsonb);
CREATE TEMP TABLE subjects(id uuid,path_id uuid,level_id uuid,status text,presentation jsonb);
CREATE TEMP TABLE foundation_topics(id uuid,parent_topic_id uuid,path_id uuid,subject_id uuid,title text,description text,sort_order int,is_locked bool,status text,is_visible bool);
CREATE TEMP TABLE assets(id uuid,status text);
CREATE TEMP TABLE courses(id uuid,path_id uuid,subject_id uuid,title text,description text,instructor_name text,duration_minutes int,level text,thumbnail_asset_id uuid,drip_content_enabled bool,certificate_enabled bool,presentation jsonb,workflow_status text,is_published bool,is_visible bool,published_at timestamptz);
CREATE TEMP TABLE library_item_assets(library_item_id uuid,asset_id uuid,purpose text);
CREATE TEMP TABLE library_items(id uuid,path_id uuid,subject_id uuid,title text,description text,item_type text,is_locked bool,external_url text,workflow_status text,is_visible bool,updated_at timestamptz);
INSERT INTO paths VALUES ('00000000-0000-0000-0000-000000000001',NULL,'active','{}');
INSERT INTO subjects VALUES ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',NULL,'active','{}');
INSERT INTO foundation_topics SELECT md5('topic-'||n::text)::uuid,NULL,'00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','topic-'||n::text,'',n,false,'active',true FROM generate_series(1,50) n;
INSERT INTO courses SELECT md5('course-'||n::text)::uuid,'00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','course-'||n,'','',0,'',NULL,false,false,'{}','approved',true,true,now() - n * interval '1 minute' FROM generate_series(1,51) n;
INSERT INTO library_items SELECT md5('library-'||n::text)::uuid,'00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','library-'||n,'','pdf',true,'https://secret.example','approved',true,now() - n * interval '1 minute' FROM generate_series(1,51) n;
INSERT INTO foundation_topics VALUES
 (md5('topic-51')::uuid,md5('topic-1')::uuid,'00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','late child','',51,true,'active',true),
 (md5('hidden')::uuid,NULL,'00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','hidden','',52,false,'active',false),
 (md5('other')::uuid,NULL,'00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','other','',53,false,'active',true);`)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, nil)
	path, subject := "00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"
	first, err := repo.ListLearnerFoundationPage(ctx, path, subject, 1, 50)
	if err != nil || len(first.Items) != 50 || !first.HasMore {
		t.Fatalf("first: %+v %v", first, err)
	}
	second, err := repo.ListLearnerFoundationPage(ctx, path, subject, 2, 50)
	if err != nil || len(second.Items) != 1 || second.HasMore || second.Items[0].Title != "late child" || second.Items[0].ParentTopicID != first.Items[0].ID {
		t.Fatalf("second: %+v %v", second, err)
	}
	if _, err := repo.ListLearnerFoundationPage(ctx, path, "00000000-0000-0000-0000-000000000003", 1, 50); err == nil {
		t.Fatal("foreign subject must be rejected")
	}
	handler := contenthttp.NewLearningSpaces(contentapp.NewService(repo), nil)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/"+path+"/subjects/"+subject+"/foundation?page=2&limit=50", nil))
	if w.Code != http.StatusOK || w.Header().Get("Cache-Control") != "private, no-store" || !strings.Contains(w.Body.String(), `"title":"late child"`) || !strings.Contains(w.Body.String(), `"isFree":false`) {
		t.Fatalf("HTTP page: %d %s", w.Code, w.Body.String())
	}
	// A subject-wide hard lock affects discovery and direct read models without rewriting content rows.
	if _, err := db.Exec(ctx, `UPDATE subjects SET presentation='{"settings":{"lockSkillsForNonSubscribers":true,"lockLibraryForNonSubscribers":true}}' WHERE id=$1`, subject); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE library_items SET is_locked=false`); err != nil {
		t.Fatal(err)
	}
	locked, err := repo.ListLearnerFoundationPage(ctx, path, subject, 1, 50)
	if err != nil || len(locked.Items) != 50 || !locked.Items[0].IsLocked {
		t.Fatalf("subject-wide foundation lock ignored: items=%d err=%v", len(locked.Items), err)
	}
	lockedSpace, err := repo.GetLearningSpace(ctx, path, subject, 50)
	if err != nil || !lockedSpace.Foundation[0].IsLocked || !lockedSpace.LibraryItems[0].IsLocked {
		t.Fatalf("subject lock ignored in learning space: %v", err)
	}
	lockedLibrary, err := repo.ListLearnerResourcePage(ctx, path, subject, "library", 1, 50)
	if err != nil || !lockedLibrary.Library[0].IsLocked {
		t.Fatalf("subject library lock ignored: %v", err)
	}
	counts, err := repo.CountSubjectAccessContent(ctx, path, subject)
	if err != nil || counts.FoundationFree != 0 || counts.FoundationPaid != 51 || counts.LibraryFree != 0 || counts.LibraryPaid != 51 {
		t.Fatalf("subject hard lock guide mismatch: %+v %v", counts, err)
	}
	if _, err := db.Exec(ctx, `UPDATE subjects SET presentation='{"settings":{"lockSkillsForNonSubscribers":false,"lockLibraryForNonSubscribers":false}}' WHERE id=$1`, subject); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `UPDATE library_items SET is_locked=true`); err != nil {
		t.Fatal(err)
	}
	unlocked, err := repo.ListLearnerFoundationPage(ctx, path, subject, 1, 50)
	if err != nil || unlocked.Items[0].IsLocked {
		t.Fatalf("restoration failed: %v", err)
	}
	if _, err := db.Exec(ctx, `UPDATE foundation_topics SET is_visible=false WHERE id=md5('topic-1')::uuid`); err != nil {
		t.Fatal(err)
	}
	page, err := repo.ListLearnerFoundationPage(ctx, path, subject, 1, 50)
	if err != nil || len(page.Items) != 49 || page.HasMore {
		t.Fatalf("hidden root must hide child in pagination: %+v %v", page, err)
	}
	space, err := repo.GetLearningSpace(ctx, path, subject, 50)
	if err != nil || len(space.Foundation) != 49 || space.FoundationHasMore {
		t.Fatalf("hidden root must hide child in learning space: %+v %v", space, err)
	}
	for _, kind := range []string{"courses", "library"} {
		first, err := repo.ListLearnerResourcePage(ctx, path, subject, kind, 1, 50)
		if err != nil || !first.HasMore {
			t.Fatalf("%s first: %+v %v", kind, first, err)
		}
		w = httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/"+path+"/subjects/"+subject+"/resources/"+kind+"?page=2&limit=50", nil))
		if w.Code != http.StatusOK || w.Header().Get("Cache-Control") != "private, no-store" || !strings.Contains(w.Body.String(), `"title":"`+strings.TrimSuffix(kind, "s")+`-51"`) || strings.Contains(w.Body.String(), "secret.example") {
			t.Fatalf("%s HTTP page: %d %s", kind, w.Code, w.Body.String())
		}
	}
}
