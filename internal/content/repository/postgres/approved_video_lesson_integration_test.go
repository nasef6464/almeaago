package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	content "github.com/nasef6464/almeaago/internal/content/domain"
)

// Approved+published placement is the learner visibility contract: a locked
// (subscription) approved video lesson must be listed and readable so the
// application layer can apply entitlement, while draft/hidden lessons and
// lessons in an unpublished course must not reach the learner at all.
func TestApprovedVideoLessonLearnerVisibilityPostgres(t *testing.T) {
	if os.Getenv("CONTENT_SCOPE_DB_TEST") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("CONTENT_SCOPE_DB_TEST=1 and isolated DATABASE_URL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	admin, err := pgxpool.New(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := fmt.Sprintf("approved_video_%d", time.Now().UnixNano())
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer func() {
		_, _ = admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	}()
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	cfg.MaxConns = 2
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	ddl := []string{
		`CREATE TABLE paths (id uuid PRIMARY KEY,status text,parent_path_id uuid,presentation jsonb NOT NULL DEFAULT '{}')`,
		`CREATE TABLE levels (id uuid PRIMARY KEY,path_id uuid,status text,presentation jsonb NOT NULL DEFAULT '{}')`,
		`CREATE TABLE subjects (id uuid PRIMARY KEY,path_id uuid,status text,level_id uuid,presentation jsonb NOT NULL DEFAULT '{}')`,
		`CREATE TABLE assets (id uuid PRIMARY KEY, status text)`,
		`CREATE TABLE courses (
			id uuid PRIMARY KEY, path_id uuid, subject_id uuid,
			title text, description text, instructor_name text, duration_minutes int,
			level text, thumbnail_asset_id uuid, drip_content_enabled bool,
			certificate_enabled bool, workflow_status text, is_published bool, is_visible bool,
			presentation jsonb NOT NULL DEFAULT '{}')`,
		`CREATE TABLE course_modules (
			id uuid PRIMARY KEY, course_id uuid, status text,
			sort_order int, title text, description text)`,
		`CREATE TABLE lessons (
			id uuid PRIMARY KEY, path_id uuid, subject_id uuid,
			title text, description text, lesson_type text, duration_seconds int,
			is_locked bool, workflow_status text, is_visible bool,
			content_text text, video_url text, video_source text)`,
		`CREATE TABLE course_lessons (
			module_id uuid, lesson_id uuid, is_preview bool, sort_order int)`,
	}
	for _, sql := range ddl {
		if _, err := db.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	const (
		pathID        = "01900000-0000-7000-8000-000000011001"
		subjectID     = "01900000-0000-7000-8000-000000012001"
		courseID      = "01900000-0000-7000-8000-000000013001"
		draftCourseID = "01900000-0000-7000-8000-000000013002"
		moduleID      = "01900000-0000-7000-8000-000000013003"
		draftModuleID = "01900000-0000-7000-8000-000000013004"
		approvedVideo = "01900000-0000-7000-8000-000000014001"
		draftVideo    = "01900000-0000-7000-8000-000000014002"
		hiddenVideo   = "01900000-0000-7000-8000-000000014003"
		unpublished   = "01900000-0000-7000-8000-000000014004"
	)
	inserts := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO paths(id,status) VALUES($1,'active')`, []any{pathID}},
		{`INSERT INTO subjects(id,path_id,status) VALUES($1,$2,'active')`, []any{subjectID, pathID}},
		{`INSERT INTO courses VALUES($1,$2,$3,'published','','teacher',30,'beginner',NULL,false,false,'approved',true,true,'{}')`, []any{courseID, pathID, subjectID}},
		{`INSERT INTO courses VALUES($1,$2,$3,'unpublished','','teacher',30,'beginner',NULL,false,false,'approved',false,true,'{}')`, []any{draftCourseID, pathID, subjectID}},
		{`INSERT INTO course_modules VALUES($1,$2,'active',0,'module',''),($3,$4,'active',0,'module','')`, []any{moduleID, courseID, draftModuleID, draftCourseID}},
		// Approved subscription-locked video lesson in the published course.
		{`INSERT INTO lessons VALUES($1,$2,$3,'approved video','','video',60,true,'approved',true,'','https://example.test/v','youtube')`, []any{approvedVideo, pathID, subjectID}},
		{`INSERT INTO lessons VALUES($1,$2,$3,'draft video','','video',60,false,'draft',true,'','https://example.test/d','youtube')`, []any{draftVideo, pathID, subjectID}},
		{`INSERT INTO lessons VALUES($1,$2,$3,'hidden video','','video',60,false,'approved',false,'','https://example.test/h','youtube')`, []any{hiddenVideo, pathID, subjectID}},
		{`INSERT INTO lessons VALUES($1,$2,$3,'unpublished course video','','video',60,false,'approved',true,'','https://example.test/u','youtube')`, []any{unpublished, pathID, subjectID}},
		{`INSERT INTO course_lessons VALUES($1,$2,false,0),($1,$3,false,1),($1,$4,false,2),($5,$6,false,0)`, []any{moduleID, approvedVideo, draftVideo, hiddenVideo, draftModuleID, unpublished}},
	}
	for _, row := range inserts {
		if _, err := db.Exec(ctx, row.sql, row.args...); err != nil {
			t.Fatal(err)
		}
	}

	repo := New(db, nil)
	course, err := repo.GetLearnerCourse(ctx, courseID)
	if err != nil {
		t.Fatal(err)
	}
	if len(course.Modules) != 1 || len(course.Modules[0].Lessons) != 1 ||
		course.Modules[0].Lessons[0].ID != approvedVideo {
		t.Fatalf("only the approved visible video lesson may be listed: %+v", course.Modules)
	}
	detail, err := repo.GetLearnerCourseLesson(ctx, courseID, approvedVideo)
	if err != nil {
		t.Fatalf("approved locked video lesson must be readable for entitlement check: %v", err)
	}
	if detail.VideoURL != "https://example.test/v" || !detail.IsLocked {
		t.Fatalf("detail must carry video URL and lock flag: %+v", detail)
	}
	for name, pair := range map[string][2]string{
		"draft lesson":        {courseID, draftVideo},
		"hidden lesson":       {courseID, hiddenVideo},
		"unpublished course":  {draftCourseID, unpublished},
		"cross-course lesson": {draftCourseID, approvedVideo},
	} {
		if _, err := repo.GetLearnerCourseLesson(ctx, pair[0], pair[1]); !errors.Is(err, content.ErrNotFound) {
			t.Fatalf("%s must not be readable: %v", name, err)
		}
	}
}
