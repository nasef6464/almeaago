package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// Requires an isolated DATABASE_URL with migrations applied (Database CI).
// Proves the (student_id, date_key) primary key + ON CONFLICT DO NOTHING
// keeps the first attempt: a second record with different answers returns
// the original row and inserts nothing.
func TestSpeedDrillAttemptRecordedOncePostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	const student = "00000000-0000-4000-8000-000000000115"
	if _, err := db.Exec(ctx, `
		INSERT INTO users(id, email, name, password_hash)
		VALUES($1, 'speed-drill-115@example.invalid', 'Speed Drill', 'x')
		ON CONFLICT (id) DO NOTHING`, student); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, student)
	})
	if _, err := db.Exec(ctx, `DELETE FROM speed_drill_attempts WHERE student_id = $1`, student); err != nil {
		t.Fatal(err)
	}

	repo := New(db)
	if attempt, err := repo.GetSpeedDrillAttempt(ctx, student, "2026-12-31"); err != nil || attempt != nil {
		t.Fatalf("attempt before submission: %#v err=%v", attempt, err)
	}
	first := learning.SpeedDrillGradeResult{
		DateKey: "2026-12-31", Score: 1, TotalQuestions: 5,
		Items: []learning.SpeedDrillGradeItem{
			{QuestionID: "spd_q1", SelectedOptionIndex: 0, Correct: false, CorrectOptionIndex: 1, SpeedTrick: "trick"},
			{QuestionID: "spd_q2", SelectedOptionIndex: 0, Correct: true, CorrectOptionIndex: 0, SpeedTrick: "trick"},
			{QuestionID: "spd_q3", SelectedOptionIndex: -1, Correct: false, CorrectOptionIndex: 2, SpeedTrick: "trick"},
			{QuestionID: "spd_q4", SelectedOptionIndex: 0, Correct: false, CorrectOptionIndex: 3, SpeedTrick: "trick"},
			{QuestionID: "spd_q5", SelectedOptionIndex: 0, Correct: false, CorrectOptionIndex: 1, SpeedTrick: "trick"},
		},
	}
	stored, inserted, err := repo.RecordSpeedDrillAttempt(ctx, student, first)
	if err != nil || !inserted || stored.Score != 1 {
		t.Fatalf("first record: %#v inserted=%v err=%v", stored, inserted, err)
	}

	perfect := first
	perfect.Score = 5
	perfect.Items = append([]learning.SpeedDrillGradeItem(nil), first.Items...)
	for i := range perfect.Items {
		perfect.Items[i].SelectedOptionIndex = perfect.Items[i].CorrectOptionIndex
		perfect.Items[i].Correct = true
	}
	replay, inserted, err := repo.RecordSpeedDrillAttempt(ctx, student, perfect)
	if err != nil || inserted {
		t.Fatalf("replay inserted=%v err=%v", inserted, err)
	}
	if replay.Score != 1 || replay.Items[0].SelectedOptionIndex != 0 {
		t.Fatalf("replay returned re-graded attempt: %#v", replay)
	}
	var rows int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM speed_drill_attempts WHERE student_id = $1`, student).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 1 {
		t.Fatalf("expected exactly one stored attempt, got %d", rows)
	}
}
