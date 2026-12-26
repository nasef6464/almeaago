package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Exercise the actual migration SQL on an isolated local PostgreSQL schema,
// including its real foreign keys and the atomic failure semantics of the runner.
func TestLessonCheckpointResultMigrationDownPreservesPostgres(t *testing.T) {
	dsn := os.Getenv("MIGRATION_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("fresh local test database not configured")
	}
	config, err := localConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	conn, err := pgx.ConnectConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(context.Background())

	schema := pgx.Identifier{fmt.Sprintf("checkpoint_rollback_%d", time.Now().UnixNano())}.Sanitize()
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer conn.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	if _, err := conn.Exec(ctx, "SET search_path TO "+schema); err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"users", "lessons", "courses", "foundation_topics"} {
		if _, err := conn.Exec(ctx, "CREATE TABLE "+table+" (id uuid PRIMARY KEY)"); err != nil {
			t.Fatal(err)
		}
	}
	load := func(direction string) string {
		t.Helper()
		raw, err := os.ReadFile("../../migrations/000097_lesson_checkpoint_results." + direction + ".sql")
		if err != nil {
			t.Fatal(err)
		}
		sql, err := migrationBody(string(raw))
		if err != nil {
			t.Fatal(err)
		}
		return sql
	}
	apply := func(sql string) error {
		tx, err := conn.Begin(ctx)
		if err != nil {
			return err
		}
		defer tx.Rollback(ctx)
		if _, err := tx.Exec(ctx, sql); err != nil {
			return err
		}
		return tx.Commit(ctx)
	}
	up, down := load("up"), load("down")
	if err := apply(up); err != nil {
		t.Fatal(err)
	}
	const student = "00000000-0000-0000-0000-000000000001"
	const lesson = "00000000-0000-0000-0000-000000000002"
	const course = "00000000-0000-0000-0000-000000000003"
	for table, id := range map[string]string{"users": student, "lessons": lesson, "courses": course} {
		if _, err := conn.Exec(ctx, "INSERT INTO "+table+"(id) VALUES($1)", id); err != nil {
			t.Fatal(err)
		}
	}
	for _, row := range []struct {
		id     string
		passed bool
	}{{"required-pass", true}, {"optional-dismissal", false}} {
		if _, err := conn.Exec(ctx, `INSERT INTO lesson_checkpoint_results
			(student_id,lesson_id,course_id,question_id,definition_fingerprint,passed)
			VALUES($1,$2,$3,$4,repeat('a',64),$5)`, student, lesson, course, row.id, row.passed); err != nil {
			t.Fatal(err)
		}
	}
	err = apply(down)
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "P0001" || pgErr.Message != "cannot roll back lesson checkpoint results while learner results exist" {
		t.Fatalf("expected populated rollback to be refused explicitly; got %v", err)
	}
	var passed, dismissed int
	if err := conn.QueryRow(ctx, `SELECT count(*) FILTER (WHERE passed AND question_id='required-pass'),
		count(*) FILTER (WHERE NOT passed AND question_id='optional-dismissal') FROM lesson_checkpoint_results`).Scan(&passed, &dismissed); err != nil || passed != 1 || dismissed != 1 {
		t.Fatalf("refused rollback lost learner outcomes: passed=%d dismissed=%d err=%v", passed, dismissed, err)
	}
	// The only deletion here is of this isolated test's synthetic fixtures.
	if _, err := conn.Exec(ctx, "DELETE FROM lesson_checkpoint_results"); err != nil {
		t.Fatal(err)
	}
	if err := apply(down); err != nil {
		t.Fatalf("empty rollback failed: %v", err)
	}
	var exists bool
	if err := conn.QueryRow(ctx, "SELECT to_regclass('lesson_checkpoint_results') IS NOT NULL").Scan(&exists); err != nil || exists {
		t.Fatalf("empty rollback did not remove the table: exists=%v err=%v", exists, err)
	}
	if err := apply(up); err != nil {
		t.Fatalf("empty re-apply failed: %v", err)
	}
	var count int
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM lesson_checkpoint_results").Scan(&count); err != nil || count != 0 {
		t.Fatalf("re-applied table is not empty: count=%d err=%v", count, err)
	}
}
