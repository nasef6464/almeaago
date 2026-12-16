package postgres

import (
	"context"
	"os"
	"reflect"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestLessonInteractiveAnswersPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies public migrations")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec(ctx, `CREATE TEMP TABLE lesson_interactive_answers (LIKE public.lesson_interactive_answers INCLUDING ALL)`); err != nil {
		t.Fatal(err)
	}
	repo := New(db, nil)
	const (
		student     = "24000000-0000-4000-8000-000000000001"
		other       = "24000000-0000-4000-8000-000000000002"
		course      = "24000000-0000-4000-8000-000000000011"
		lesson      = "24000000-0000-4000-8000-000000000021"
		otherLesson = "24000000-0000-4000-8000-000000000022"
	)
	if err := repo.AddInteractiveAnswers(ctx, student, course, lesson, []string{"q2", "q1", "q1"}); err != nil {
		t.Fatalf("add initial answers: %v", err)
	}
	got, err := repo.ListInteractiveAnswers(ctx, student, course, lesson)
	if err != nil || !reflect.DeepEqual(got, []string{"q1", "q2"}) {
		t.Fatalf("ordered idempotent answers = %v err=%v", got, err)
	}
	if err := repo.AddInteractiveAnswers(ctx, student, course, lesson, []string{"q2", "q3"}); err != nil {
		t.Fatalf("add overlapping answers: %v", err)
	}
	got, err = repo.ListInteractiveAnswers(ctx, student, course, lesson)
	if err != nil || !reflect.DeepEqual(got, []string{"q1", "q2", "q3"}) {
		t.Fatalf("answers after overlap = %v err=%v", got, err)
	}
	if got, err := repo.ListInteractiveAnswers(ctx, other, course, lesson); err != nil || len(got) != 0 {
		t.Fatalf("foreign student scope leaked: %v err=%v", got, err)
	}
	if got, err := repo.ListInteractiveAnswers(ctx, student, course, otherLesson); err != nil || len(got) != 0 {
		t.Fatalf("foreign lesson scope leaked: %v err=%v", got, err)
	}
	var total int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM lesson_interactive_answers WHERE student_id=$1::uuid`, student).Scan(&total); err != nil || total != 3 {
		t.Fatalf("stored answer count=%d err=%v", total, err)
	}
}
