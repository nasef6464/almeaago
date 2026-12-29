package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

func TestLearningReminderPolicyPostgres(t *testing.T) {
	dsn := os.Getenv("LEARNING_REMINDER_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("LEARNING_REMINDER_TEST_DATABASE_URL not set")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("loopback database required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	makeUser := func(suffix string) string {
		var id string
		if e := db.QueryRow(ctx, "INSERT INTO users(email,name,password_hash) VALUES ($1,'Synthetic','test') RETURNING id::text", fmt.Sprintf("reminder-%d-%s@test.invalid", time.Now().UnixNano(), suffix)).Scan(&id); e != nil {
			t.Fatal(e)
		}

		return id
	}
	a, b := makeUser("a"), makeUser("b")
	defer func() { _, _ = db.Exec(context.Background(), "DELETE FROM users WHERE id IN ($1,$2)", a, b) }()
	repo := New(db)
	p, err := repo.GetLearningReminderPolicy(ctx, a)
	if err != nil || p.Enabled || p.Revision != 0 {
		t.Fatalf("default %+v %v", p, err)
	}
	p.Enabled = true
	var wg sync.WaitGroup
	outcomes := make(chan error, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, e := repo.SaveLearningReminderPolicy(ctx, a, p, 0); outcomes <- e }()
	}
	wg.Wait()
	close(outcomes)
	var ok, conflicts int
	for e := range outcomes {
		if e == nil {
			ok++
		} else if errors.Is(e, communication.ErrConflict) {
			conflicts++
		} else {
			t.Fatal(e)
		}
	}
	if ok != 1 || conflicts != 1 {
		t.Fatalf("outcomes %d %d", ok, conflicts)
	}
	p.MinuteOfDay = 1100
	saved, err := repo.SaveLearningReminderPolicy(ctx, a, p, 1)
	if err != nil || saved.Revision != 2 {
		t.Fatalf("save %+v %v", saved, err)
	}
	stale := communication.DefaultLearningReminderPolicy()
	revoked, err := repo.SaveLearningReminderPolicy(ctx, a, stale, 1)
	if err != nil || revoked.Enabled || revoked.MinuteOfDay != 1100 || revoked.Revision != 3 {
		t.Fatalf("stale disable %+v %v", revoked, err)
	}
	if _, err := repo.SaveLearningReminderPolicy(ctx, a, p, 2); !errors.Is(err, communication.ErrConflict) {
		t.Fatalf("stale enable %v", err)
	}
	other, err := repo.GetLearningReminderPolicy(ctx, b)
	if err != nil || other.Enabled || other.Revision != 0 {
		t.Fatalf("other %+v %v", other, err)
	}
	persisted, err := repo.GetLearningReminderPolicy(ctx, a)
	if err != nil || persisted.Enabled || persisted.Revision != 3 {
		t.Fatalf("persisted %+v %v", persisted, err)
	}
	// Rollback must not discard an explicit opt-out (or any other saved policy).
	down, err := os.ReadFile("../../../../migrations/000112_student_learning_reminder_policy.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	_, downErr := tx.Exec(ctx, strings.TrimSuffix(strings.TrimPrefix(string(down), "BEGIN;\n"), "COMMIT;\n"))
	_ = tx.Rollback(ctx)
	if downErr == nil || !strings.Contains(downErr.Error(), "learning reminder preferences exist") {
		t.Fatalf("rollback did not reject saved policy: %v", downErr)
	}
	if retained, readErr := repo.GetLearningReminderPolicy(ctx, a); readErr != nil || retained.Enabled || retained.Revision != 3 {
		t.Fatalf("retained opt-out %+v %v", retained, readErr)
	}
}
