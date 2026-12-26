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

// A writer committing a pin while downgrade waits for the table lock must
// never be lost. Exercise the actual migration pair in independent sessions.
func TestLessonCheckpointPinRollbackSerializesConcurrentImportPostgres(t *testing.T) {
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
	writer, err := pgx.ConnectConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer writer.Close(context.Background())
	schema := pgx.Identifier{fmt.Sprintf("pin_rollback_%d", time.Now().UnixNano())}.Sanitize()
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer conn.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	for _, session := range []*pgx.Conn{conn, writer} {
		if _, err := session.Exec(ctx, "SET search_path TO "+schema); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := conn.Exec(ctx, `CREATE TABLE lessons (id uuid PRIMARY KEY);
		CREATE TABLE question_versions (question_id uuid NOT NULL, version integer NOT NULL, PRIMARY KEY(question_id,version));`); err != nil {
		t.Fatal(err)
	}
	load := func(direction string) string {
		t.Helper()
		raw, err := os.ReadFile("../../migrations/000098_lesson_checkpoint_question_pins." + direction + ".sql")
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
	const lesson = "00000000-0000-0000-0000-000000000001"
	const question = "00000000-0000-0000-0000-000000000002"
	if _, err := conn.Exec(ctx, "INSERT INTO lessons VALUES($1)", lesson); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, "INSERT INTO question_versions VALUES($1,2)", question); err != nil {
		t.Fatal(err)
	}
	writeTx, err := writer.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer writeTx.Rollback(ctx)
	if _, err := writeTx.Exec(ctx, `INSERT INTO lesson_checkpoint_question_pins
		(lesson_id,checkpoint_id,question_id,question_version) VALUES($1,'pin',$2,2)`, lesson, question); err != nil {
		t.Fatal(err)
	}
	finished := make(chan error, 1)
	go func() { finished <- apply(down) }()

	// The prior guard checked an empty snapshot and waited at DROP; the fixed
	// guard waits before reading. Observe the real lock wait, then commit the
	// concurrent import so the downgrade must see it.
	deadline := time.Now().Add(5 * time.Second)
	for {
		var waiting bool
		if err := writeTx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_locks
			WHERE relation='lesson_checkpoint_question_pins'::regclass
			AND mode='AccessExclusiveLock' AND NOT granted)`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting {
			break
		}
		select {
		case err := <-finished:
			t.Fatalf("rollback did not wait for concurrent import: %v", err)
		default:
		}
		if time.Now().After(deadline) {
			t.Fatal("rollback did not request exclusive table lock")
		}
		time.Sleep(10 * time.Millisecond)
	}
	if err := writeTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	err = <-finished
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "P0001" || pgErr.Message != "cannot roll back lesson checkpoint pins while imported references exist" {
		t.Fatalf("expected rollback refusal after import commit; got %v", err)
	}
	var count int
	if err := conn.QueryRow(ctx, `SELECT count(*) FROM lesson_checkpoint_question_pins
		WHERE lesson_id=$1 AND checkpoint_id='pin' AND question_id=$2 AND question_version=2`, lesson, question).Scan(&count); err != nil || count != 1 {
		t.Fatalf("concurrent imported pin lost: count=%d err=%v", count, err)
	}
	// Also prove the normal already-populated refusal and disposable empty rollback.
	if err := apply(down); !errors.As(err, &pgErr) || pgErr.Code != "P0001" {
		t.Fatalf("existing imported pin did not refuse rollback: %v", err)
	}
	if _, err := conn.Exec(ctx, "DELETE FROM lesson_checkpoint_question_pins"); err != nil {
		t.Fatal(err)
	}
	if err := apply(down); err != nil {
		t.Fatalf("empty rollback failed: %v", err)
	}
	if err := apply(up); err != nil {
		t.Fatalf("empty re-apply failed: %v", err)
	}
}
