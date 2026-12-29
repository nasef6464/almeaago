package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identityrepo "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/config"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

func TestLearningReminderMountedHTTPPostgres(t *testing.T) {
	dsn := os.Getenv("LEARNING_REMINDER_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated PostgreSQL required")
	}
	pc, err := pgxpool.ParseConfig(dsn)
	if err != nil || pc.ConnConfig.Host != "127.0.0.1" || len(pc.ConnConfig.Fallbacks) != 0 {
		t.Fatal("loopback PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, pc)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	repo := identityrepo.New(db)
	var users []identity.User
	defer func() {
		for _, u := range users {
			_, _ = db.Exec(context.Background(), "DELETE FROM users WHERE id=$1", u.ID)
		}
	}()
	password := rand.Text() + "Aa9!"
	hash, err := security.HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	for _, role := range []identity.Role{identity.RoleStudent, identity.RoleStudent, identity.RoleParent} {
		u, e := repo.CreateUser(ctx, "Synthetic", rand.Text()+"@example.invalid", hash, role)
		if e != nil {
			t.Fatal(e)
		}
		users = append(users, u)
	}
	api, _ := buildServer(config.Config{Environment: "development", ClassroomPINSecret: "synthetic-only"}, slog.New(slog.NewTextHandler(io.Discard, nil)), db, nil)
	type session struct {
		cookie *http.Cookie
		csrf   string
	}
	request := func(method, path string, body any, s session, withCSRF bool, want int) *httptest.ResponseRecorder {
		t.Helper()
		raw, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(method, path, bytes.NewReader(raw)).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		if s.cookie != nil {
			r.AddCookie(s.cookie)
		}
		if withCSRF {
			r.Header.Set("X-CSRF-Token", s.csrf)
		}
		w := httptest.NewRecorder()
		api.Handler.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s status %d want %d: %s", method, path, w.Code, want, w.Body.String())
		}
		return w
	}
	login := func(u identity.User) session {
		t.Helper()
		w := request("POST", "/api/v1/auth/login", map[string]string{"email": u.Email, "password": password}, session{}, false, 200)
		var auth struct{ CSRFToken string }
		if e := json.Unmarshal(w.Body.Bytes(), &auth); e != nil || auth.CSRFToken == "" {
			t.Fatal("login token missing")
		}
		for _, c := range w.Result().Cookies() {
			if c.Name == "almeaa_access_token" {
				return session{c, auth.CSRFToken}
			}
		}
		t.Fatal("login cookie missing")
		return session{}
	}
	a, b, parent := login(users[0]), login(users[1]), login(users[2])
	path := "/api/v1/notifications/me/learning-reminder-policy"
	type result struct {
		Policy          communication.LearningReminderPolicy
		DeliveryEnabled bool
	}
	read := func(s session) result {
		t.Helper()
		w := request("GET", path, nil, s, false, 200)
		var out result
		if err = json.Unmarshal(w.Body.Bytes(), &out); err != nil || out.DeliveryEnabled || w.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("projection %v %v", out, err)
		}
		return out
	}
	request("GET", path, nil, session{}, false, 401)
	request("GET", path, nil, parent, false, 403)
	if first := read(a); first.Policy.Enabled || first.Policy.Revision != 0 {
		t.Fatalf("default %+v", first)
	}
	body := map[string]any{"enabled": true, "timezone": "Asia/Riyadh", "days": []int{1, 3}, "minuteOfDay": 1020, "quietStartMinute": 1320, "quietEndMinute": 480, "maxPerWeek": 2, "expectedRevision": 0}
	request("PUT", path, body, a, false, 403)
	request("POST", path+"/preview", body, a, true, 200)
	if read(a).Policy.Revision != 0 {
		t.Fatal("preview wrote policy")
	}
	request("PUT", path, body, a, true, 200)
	if p := read(a).Policy; !p.Enabled || p.Revision != 1 {
		t.Fatalf("save %+v", p)
	}
	if p := read(b).Policy; p.Enabled || p.Revision != 0 {
		t.Fatalf("other %+v", p)
	}
	request("PUT", path, body, a, true, 409)
	body["enabled"] = false
	request("PUT", path, body, a, true, 200)
	if p := read(a).Policy; p.Enabled || p.Revision != 2 {
		t.Fatalf("cancel %+v", p)
	}
	var n int
	if err = db.QueryRow(ctx, "SELECT count(*) FROM notification_deliveries WHERE recipient_user_id IN ($1,$2,$3)", users[0].ID, users[1].ID, users[2].ID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("unexpected deliveries %d %v", n, err)
	}
}
