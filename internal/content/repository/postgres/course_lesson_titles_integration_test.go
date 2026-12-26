package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestCourseModuleLessonTitlesPostgres(t *testing.T) {
	if os.Getenv("ALMEAA_ISOLATED_POSTGRES") != "1" || os.Getenv("DATABASE_URL") == "" {
		t.Skip("isolated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, statement := range []string{
		`CREATE TEMP TABLE courses(id uuid PRIMARY KEY,path_id uuid,subject_id uuid)`,
		`CREATE TEMP TABLE course_modules(id uuid PRIMARY KEY,course_id uuid,title text,description text,sort_order int,status text,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now())`,
		`CREATE TEMP TABLE lessons(id uuid PRIMARY KEY,path_id uuid,subject_id uuid,title text)`,
		`CREATE TEMP TABLE course_lessons(module_id uuid,lesson_id uuid,sort_order int,is_preview bool)`,
		`INSERT INTO courses VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020')`,
		`INSERT INTO course_modules (id,course_id,title,description,sort_order,status) VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','section','',1,'active')`,
		`INSERT INTO lessons VALUES ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020','Visible title'),('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000021','Foreign subject title')`,
		`INSERT INTO course_lessons VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003',1,true),('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000004',2,false)`,
	} {
		if _, err := db.Exec(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	assertTitles := func(rows []content.CourseLessonPlacement) {
		t.Helper()
		if len(rows) != 2 || rows[0].LessonTitle != "Visible title" || rows[0].SortOrder != 1 || !rows[0].IsPreview || rows[1].LessonTitle != "" || rows[1].SortOrder != 2 {
			t.Fatalf("incorrect placement projection: %+v", rows)
		}
	}
	repo := New(db, operationspg.NewAuditWriter())
	modules, err := repo.ListCourseModules(ctx, "00000000-0000-4000-8000-000000000001")
	if err != nil || len(modules) != 1 {
		t.Fatalf("modules: %v %v", modules, err)
	}
	assertTitles(modules[0].Lessons)
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	rows, err := listModuleLessonsTx(ctx, tx, "00000000-0000-4000-8000-000000000002")
	if err != nil {
		t.Fatal(err)
	}
	assertTitles(rows)
}
