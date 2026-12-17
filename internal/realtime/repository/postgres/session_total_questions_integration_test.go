package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestTeacherSessionsIncludePublishedQuestionCountsPostgres(t *testing.T) {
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
	const teacher = "33000000-0000-4000-8000-000000000001"
	const school = "33000000-0000-4000-8000-000000000002"
	const sessionOne = "33000000-0000-4000-8000-000000000011"
	const sessionTwo = "33000000-0000-4000-8000-000000000012"
	_, err = db.Exec(ctx, `
		CREATE TEMP TABLE classroom_sessions(
			id uuid PRIMARY KEY, school_id uuid, class_id uuid, subject_id uuid, teacher_id uuid,
			status text, day text, period integer, published_mode text, active_batch_id uuid,
			active_question_ordinal integer, pin_expires_at timestamptz, revision integer,
			started_at timestamptz, ended_at timestamptz, created_at timestamptz, updated_at timestamptz
		);
		CREATE TEMP TABLE classroom_questions(
			id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, published_at timestamptz
		);
		INSERT INTO classroom_sessions VALUES
			('33000000-0000-4000-8000-000000000011', '33000000-0000-4000-8000-000000000002', gen_random_uuid(), gen_random_uuid(), '33000000-0000-4000-8000-000000000001', 'ended', '2026-12-17', 1, 'single', NULL, NULL, now(), 1, now(), now(), now(), now()),
			('33000000-0000-4000-8000-000000000012', '33000000-0000-4000-8000-000000000002', gen_random_uuid(), gen_random_uuid(), '33000000-0000-4000-8000-000000000001', 'ended', '2026-12-17', 2, 'batch', NULL, NULL, now(), 1, now(), now(), now(), now());
		INSERT INTO classroom_questions(session_id, published_at) VALUES
			('33000000-0000-4000-8000-000000000011', now()), ('33000000-0000-4000-8000-000000000011', now()), ('33000000-0000-4000-8000-000000000011', NULL),
			('33000000-0000-4000-8000-000000000012', NULL);
	`)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := New(db, nil).ListTeacherSessions(ctx, teacher, "", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 {
		t.Fatalf("sessions = %d, want 2", len(rows))
	}
	counts := map[string]int{}
	for _, row := range rows {
		counts[row.ID] = row.TotalQuestions
	}
	if counts[sessionOne] != 2 || counts[sessionTwo] != 0 {
		t.Fatalf("published question counts = %#v, want sessionOne=2 sessionTwo=0", counts)
	}
}
