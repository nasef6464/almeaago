package main

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	identityrepo "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/config"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

// Exercise the installed HTTP routes and genuine persisted sessions. Every
// record is synthetic and scoped to temporary tables on one local connection.
func TestLearningInterventionRevocationHTTPPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated DATABASE_URL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() {
		t.Fatal("isolated loopback PostgreSQL required")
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
	id := func(sql string, args ...any) string {
		t.Helper()
		var v string
		if err := db.QueryRow(ctx, sql, args...).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	for _, table := range []string{"users", "user_roles", "auth_sessions", "schools", "classes", "school_memberships", "school_membership_permissions", "school_supervisor_scopes", "school_interventions", "skills"} {
		exec("CREATE TEMP TABLE " + table + " (LIKE public." + table + " INCLUDING ALL)")
	}
	user := func(name, role string) string {
		uid := id(`INSERT INTO users(name,email,password_hash,status) VALUES($1,$2,'not-a-login','active') RETURNING id::text`, name, name+"@example.invalid")
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,$2)`, uid, role)
		return uid
	}
	supervisor, student, otherStudent := user("g3-supervisor", "supervisor"), user("g3-student", "student"), user("g3-other-student", "student")
	school := id(`INSERT INTO schools(code,name,status) VALUES('G3-A','School A','active') RETURNING id::text`)
	otherSchool := id(`INSERT INTO schools(code,name,status) VALUES('G3-B','School B','active') RETURNING id::text`)
	class := id(`INSERT INTO classes(school_id,code,name,status) VALUES($1,'G3-A1','Class A1','active') RETURNING id::text`, school)
	otherClass := id(`INSERT INTO classes(school_id,code,name,status) VALUES($1,'G3-B1','Class B1','active') RETURNING id::text`, otherSchool)
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$2,'supervisor','active'),($3,$2,'supervisor','active')`, school, supervisor, otherSchool)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1,$2,'class',$3,'active'),($4,$2,'class',$5,'active')`, school, supervisor, class, otherSchool, otherClass)
	seed := func(sc, cl, st string) string {
		return id(`INSERT INTO school_interventions(school_id,class_id,student_id,path_id,subject_id,skill_id,study_plan_id,assigned_by,status) VALUES($1,$2,$3,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$4,'active') RETURNING id::text`, sc, cl, st, supervisor)
	}
	first, second := seed(school, class, student), seed(otherSchool, otherClass, otherStudent)
	type session struct{ token, csrf string }
	newSession := func(uid string) session {
		token, csrf := id("SELECT gen_random_uuid()::text"), id("SELECT gen_random_uuid()::text")
		if _, e := identityrepo.New(db).CreateSession(ctx, uid, security.DigestToken(token), security.DigestToken(csrf), time.Now().Add(time.Hour)); e != nil {
			t.Fatal(e)
		}
		return session{token, csrf}
	}
	sup, learner := newSession(supervisor), newSession(student)
	server, _ := buildServer(config.Config{}, slog.Default(), db, nil)
	request := func(s session, method, path string, body []byte, want int) string {
		t.Helper()
		req := httptest.NewRequest(method, "/api/v1/interventions/"+path, bytes.NewReader(body)).WithContext(ctx)
		if s.token != "" {
			req.Header.Set("Authorization", "Bearer "+s.token)
			req.Header.Set("X-CSRF-Token", s.csrf)
		}
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		w := httptest.NewRecorder()
		server.Handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Errorf("%s %s got %d want %d: %s", method, path, w.Code, want, w.Body.String())
		}
		if got := w.Header().Get("Cache-Control"); got != "private, no-store" {
			t.Errorf("%s %s private response must not be cached: %q", method, path, got)
		}
		return w.Body.String()
	}
	query := func(sc, cl string) string { return "staff?schoolId=" + sc + "&classId=" + cl }
	check := func(s session, path, target, foreign string) {
		t.Helper()
		body := request(s, http.MethodGet, path, nil, 200)
		if !strings.Contains(body, target) || strings.Contains(body, foreign) {
			t.Errorf("unexpected intervention scope: %s", body)
		}
	}
	request(session{}, http.MethodGet, query(school, class), nil, 401)
	check(sup, query(school, class), first, second)
	check(sup, query(otherSchool, otherClass), second, first)
	request(sup, http.MethodGet, query(school, otherClass), nil, 403)
	request(learner, http.MethodGet, query(school, class), nil, 403)
	var updated time.Time
	if err = db.QueryRow(ctx, `SELECT updated_at FROM school_interventions WHERE id=$1`, first).Scan(&updated); err != nil {
		t.Fatal(err)
	}
	patch, _ := json.Marshal(map[string]any{"expectedUpdatedAt": updated, "status": "cancelled", "minimumEvidence": 3})
	deny := func() {
		t.Helper()
		body := request(sup, http.MethodGet, query(school, class), nil, 403)
		if strings.Contains(body, first) || strings.Contains(body, student) {
			t.Errorf("denied read leaked intervention or learner identity: %s", body)
		}
		request(sup, http.MethodPatch, "staff/"+first, patch, 403)
		request(sup, http.MethodPost, "staff/"+first+"/measure", []byte(`{"expectedUpdatedAt":"`+updated.Format(time.RFC3339Nano)+`"}`), 403)
		if got := id(`SELECT status FROM school_interventions WHERE id=$1`, first); got != "active" {
			t.Errorf("denied write changed state: %s", got)
		}
		check(sup, query(otherSchool, otherClass), second, first)
		check(learner, "mine", first, second)
	}
	exec(`UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2`, school, supervisor)
	deny()
	exec(`UPDATE school_memberships SET status='active' WHERE school_id=$1 AND user_id=$2`, school, supervisor)
	check(sup, query(school, class), first, second)
	exec(`UPDATE classes SET status='archived' WHERE id=$1`, class)
	deny()
	exec(`UPDATE classes SET status='active' WHERE id=$1`, class)
	check(sup, query(school, class), first, second)
}
