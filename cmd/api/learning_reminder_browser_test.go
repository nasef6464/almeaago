package main

import (
	"context"
	"crypto/rand"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identityrepo "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/config"
	"github.com/nasef6464/almeaago/internal/platform/security"
	"github.com/redis/go-redis/v9"
)

func TestLearningReminderRealBrowser(t *testing.T) {
	if os.Getenv("LEARNING_REMINDER_LIVE") != "1" {
		t.Skip("isolated real browser opt-in required")
	}
	dsn := os.Getenv("LEARNING_REMINDER_TEST_DATABASE_URL")
	pc, err := pgxpool.ParseConfig(dsn)
	if err != nil || pc.ConnConfig.Host != "127.0.0.1" || len(pc.ConnConfig.Fallbacks) != 0 {
		t.Fatal("isolated local PostgreSQL required")
	}
	rc, err := redis.ParseURL(os.Getenv("LEARNING_REMINDER_REDIS_URL"))
	if err != nil || !strings.HasPrefix(rc.Addr, "127.0.0.1:") {
		t.Fatal("isolated local Redis required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, pc)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	redisClient := redis.NewClient(rc)
	defer redisClient.Close()
	if err = redisClient.Ping(ctx).Err(); err != nil {
		t.Fatal(err)
	}
	password := rand.Text() + "Aa9!"
	hash, err := security.HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	repo := identityrepo.New(db)
	var users []identity.User
	for _, role := range []identity.Role{identity.RoleStudent, identity.RoleStudent, identity.RoleParent} {
		u, e := repo.CreateUser(ctx, "حساب تجريبي", rand.Text()+"@example.invalid", hash, role)
		if e != nil {
			t.Fatal(e)
		}
		users = append(users, u)
		if _, e = db.Exec(ctx, "UPDATE users SET email_verified_at=now() WHERE id=$1", u.ID); e != nil {
			t.Fatal(e)
		}
	}
	defer func() {
		for _, u := range users {
			_, _ = db.Exec(context.Background(), "DELETE FROM users WHERE id=$1", u.ID)
		}
	}()
	dist, err := filepath.Abs("../../apps/web/dist")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(filepath.Join(dist, "index.html")); err != nil {
		t.Fatal("build frontend before live test")
	}
	web := httptest.NewUnstartedServer(nil)
	origin := "http://" + web.Listener.Addr().String()
	api, _ := buildServer(config.Config{Environment: "development", WebOrigin: origin, ClassroomPINSecret: "synthetic-learning-reminder-test"}, slog.New(slog.NewTextHandler(io.Discard, nil)), db, redisClient)
	static := http.FileServer(http.Dir(dist))
	web.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			api.Handler.ServeHTTP(w, r)
			return
		}
		if _, e := os.Stat(filepath.Join(dist, filepath.Clean("/"+r.URL.Path))); e == nil && r.URL.Path != "/" {
			static.ServeHTTP(w, r)
			return
		}
		http.ServeFile(w, r, filepath.Join(dist, "index.html"))
	})
	web.Start()
	defer web.Close()
	command := exec.CommandContext(ctx, "node", "tests/e2e/learning-reminder-real-stack.mjs")
	command.Dir = "../../apps/web"
	command.Env = append(os.Environ(), "G2_REMINDER_WEB="+web.URL, "G2_REMINDER_PASSWORD="+password, "G2_REMINDER_STUDENT="+users[0].Email, "G2_REMINDER_OTHER="+users[1].Email, "G2_REMINDER_PARENT="+users[2].Email)
	output, err := command.CombinedOutput()
	t.Logf("%s", output)
	if err != nil {
		t.Fatal(err)
	}
	var enabled bool
	var revision, rows, deliveries int
	if err = db.QueryRow(ctx, "SELECT enabled,revision FROM student_learning_reminder_policies WHERE user_id=$1", users[0].ID).Scan(&enabled, &revision); err != nil || enabled || revision != 2 {
		t.Fatalf("persisted cancellation: %v %d %v", enabled, revision, err)
	}
	if err = db.QueryRow(ctx, "SELECT count(*) FROM student_learning_reminder_policies WHERE user_id IN ($1,$2)", users[1].ID, users[2].ID).Scan(&rows); err != nil || rows != 0 {
		t.Fatalf("other policies: %d %v", rows, err)
	}
	if err = db.QueryRow(ctx, "SELECT count(*) FROM notification_deliveries WHERE recipient_user_id IN ($1,$2,$3)", users[0].ID, users[1].ID, users[2].ID).Scan(&deliveries); err != nil || deliveries != 0 {
		t.Fatalf("unexpected notification writes: %d %v", deliveries, err)
	}
	t.Log("ACTUAL_G2_REMINDER_POLICY_NO_DELIVERY")
}
