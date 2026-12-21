package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	identityrepo "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	orgrepo "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/config"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

// Keep the same authenticated session through a school transfer. Temporary
// tables on a single connection isolate the family from all other fixtures.
func TestParentSchoolMembershipHTTPPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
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
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	for _, table := range []string{"users", "user_roles", "schools", "school_memberships", "parent_student_relationships", "auth_sessions"} {
		exec("CREATE TEMP TABLE " + table + " (LIKE public." + table + " INCLUDING ALL)")
	}
	id := func(sql string, args ...any) string {
		t.Helper()
		var x string
		if err := db.QueryRow(ctx, sql, args...).Scan(&x); err != nil {
			t.Fatal(err)
		}
		return x
	}
	user := func(name, role string) string {
		uid := id(`INSERT INTO users(name,email,password_hash,status) VALUES($1,$2,'not-a-login','active') RETURNING id::text`, name, name+"@example.invalid")
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,$2)`, uid, role)
		return uid
	}
	parent, child, other := user("guardian", "parent"), user("child", "student"), user("other", "student")
	school := id(`INSERT INTO schools(code,name,status) VALUES('FIRST','First','active') RETURNING id::text`)
	second := id(`INSERT INTO schools(code,name,status) VALUES('SECOND','Second','active') RETURNING id::text`)
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$3,'student','active'),($2,$3,'student','active')`, school, second, child)
	exec(`INSERT INTO parent_student_relationships(parent_user_id,student_user_id,school_id,status,source) VALUES($1,$2,$3,'active','admin')`, parent, child, school)
	session := func(uid string) string {
		token := id("SELECT gen_random_uuid()::text")
		if _, err := identityrepo.New(db).CreateSession(ctx, uid, security.DigestToken(token), security.DigestToken(id("SELECT gen_random_uuid()::text")), time.Now().Add(time.Hour)); err != nil {
			t.Fatal(err)
		}
		return token
	}
	token := session(parent)
	server, _ := buildServer(config.Config{}, slog.Default(), db, nil)
	get := func(token, path string, want int) string {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/api/v1/parents/"+path, nil).WithContext(ctx)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		server.Handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Errorf("%s: got %d want %d", path, w.Code, want)
		}
		if w.Header().Get("Cache-Control") != "private, no-store" {
			t.Errorf("%s: private response must not be cached", path)
		}
		return w.Body.String()
	}
	check := func(want bool, schoolIDs ...string) {
		t.Helper()
		var out struct {
			StudentIDs []string `json:"studentIds"`
		}
		if err := json.Unmarshal([]byte(get(token, "authority", 200)), &out); err != nil {
			t.Fatal(err)
		}
		var expected []string
		if want {
			expected = []string{child}
		}
		if !slices.Equal(out.StudentIDs, expected) || out.StudentIDs == nil {
			t.Errorf("authority: got %d children, expected access=%t", len(out.StudentIDs), want)
		}
		for _, path := range []string{"dashboard", "weekly-report"} {
			body := get(token, path, 200)
			var report struct {
				Children []struct {
					StudentID string   `json:"studentId"`
					SchoolIDs []string `json:"schoolIds"`
				} `json:"children"`
			}
			if err := json.Unmarshal([]byte(body), &report); err != nil {
				t.Fatal(err)
			}
			if report.Children == nil || len(report.Children) != len(expected) || (want && (report.Children[0].StudentID != child || !slices.Equal(report.Children[0].SchoolIDs, schoolIDs))) {
				t.Errorf("wrong child scope for %s, expected access=%t", path, want)
			}
		}
		status := http.StatusForbidden
		if want {
			status = http.StatusOK
		}
		body := get(token, "children/"+child+"/results", status)
		if want {
			var results struct {
				Items []json.RawMessage `json:"items"`
			}
			if err := json.Unmarshal([]byte(body), &results); err != nil || results.Items == nil || len(results.Items) != 0 {
				t.Errorf("new learner must return an empty results array: %v", err)
			}
		}
		tx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		allowed, err := orgrepo.New(db, nil).LockParentAuthorityTx(ctx, tx, parent, child)
		if err != nil || allowed != want {
			t.Errorf("payment authority=%t want %t: %v", allowed, want, err)
		}
	}
	get("", "authority", 401)
	get(session(child), "authority", 403)
	get(token, "children/"+other+"/results", 403)
	check(true, school)
	exec("UPDATE school_memberships SET status='revoked' WHERE school_id=$1", school)
	check(false)
	exec("UPDATE school_memberships SET status='active' WHERE school_id=$1", school)
	check(true, school)
	exec("UPDATE school_memberships SET status='revoked' WHERE school_id=$1", school)
	exec("INSERT INTO parent_student_relationships(parent_user_id,student_user_id,status,source) VALUES($1,$2,'active','admin')", parent, child)
	check(true)
}
