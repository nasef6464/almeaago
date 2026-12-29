package main

import (
	"bytes"
	"context"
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

// Exercise the mounted school APIs with a genuine persisted supervisor session
// and synthetic, isolated school rows. Revocation must be effective without
// expiring the user's separate authority in another school.
func TestSupervisorSchoolMembershipRevocationHTTPPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated DATABASE_URL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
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
	value := func(sql string, args ...any) string {
		t.Helper()
		var s string
		if err := db.QueryRow(ctx, sql, args...).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	for _, table := range []string{"users", "user_roles", "auth_sessions", "schools", "classes", "school_memberships", "school_membership_permissions", "school_supervisor_scopes", "class_memberships", "teaching_assignments", "commerce_entitlements", "commerce_access_codes", "school_contracts", "school_contract_modules", "audit_logs", "paths", "assessments", "assessment_versions", "assessment_assignments", "assessment_assignment_classes", "assessment_assignment_users"} {
		exec("CREATE TEMP TABLE " + table + " (LIKE public." + table + " INCLUDING ALL)")
	}
	user := func(name, role string) string {
		uid := value(`INSERT INTO users(name,email,password_hash,status) VALUES($1,$2,'test-only','active') RETURNING id::text`, name, name+"@example.invalid")
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,$2)`, uid, role)
		return uid
	}
	supervisor, student, foreignStudent := user("school-revoke-supervisor", "supervisor"), user("school-revoke-student-a", "student"), user("school-revoke-student-b", "student")
	school := value(`INSERT INTO schools(code,name,status) VALUES('REVOKE-A','School A','active') RETURNING id::text`)
	otherSchool := value(`INSERT INTO schools(code,name,status) VALUES('REVOKE-B','School B','active') RETURNING id::text`)
	class := value(`INSERT INTO classes(school_id,code,name,status) VALUES($1,'R-A1','Class A1','active') RETURNING id::text`, school)
	otherClass := value(`INSERT INTO classes(school_id,code,name,status) VALUES($1,'R-B1','Class B1','active') RETURNING id::text`, otherSchool)
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$2,'supervisor','active'),($3,$2,'supervisor','active'),($1,$4,'student','active'),($3,$5,'student','active')`, school, supervisor, otherSchool, student, foreignStudent)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1,$2,'school',NULL,'active'),($3,$2,'class',$4,'active')`, school, supervisor, otherSchool, otherClass)
	exec(`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1,$2,'active'),($3,$4,'active')`, class, student, otherClass, foreignStudent)
	token, csrf := value("SELECT gen_random_uuid()::text"), value("SELECT gen_random_uuid()::text")
	if _, err := identityrepo.New(db).CreateSession(ctx, supervisor, security.DigestToken(token), security.DigestToken(csrf), time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	server, _ := buildServer(config.Config{}, slog.Default(), db, nil)
	call := func(signedIn bool, method, path, body string, want int) string {
		t.Helper()
		req := httptest.NewRequest(method, "/api/v1/schools"+path, bytes.NewBufferString(body)).WithContext(ctx)
		if signedIn {
			req.Header.Set("Authorization", "Bearer "+token)
			req.Header.Set("X-CSRF-Token", csrf)
		}
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		w := httptest.NewRecorder()
		server.Handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Errorf("%s %s: %d want %d: %s", method, path, w.Code, want, w.Body.String())
		}
		if w.Header().Get("Cache-Control") != "private, no-store" {
			t.Errorf("%s %s: private school response not marked no-store", method, path)
		}
		return w.Body.String()
	}
	check := func(body, wanted, unwanted string) {
		t.Helper()
		if !strings.Contains(body, wanted) || strings.Contains(body, unwanted) {
			t.Errorf("wrong school scope: expected %s, excluded %s, body %s", wanted, unwanted, body)
		}
	}
	get := func(path string, want int) string { return call(true, http.MethodGet, path, "", want) }
	call(false, http.MethodGet, "/"+school+"/roster?role=student", "", 401)
	check(get("/"+school+"/roster?role=student", 200), student, foreignStudent)
	check(get("/"+school+"/classes", 200), class, otherClass)
	check(get("/"+otherSchool+"/roster?role=student", 200), foreignStudent, student)
	exec(`UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2`, school, supervisor)
	check(get("/", 200), otherSchool, school)
	check(get("/context", 200), otherSchool, school)
	for _, path := range []string{"/" + school, "/" + school + "/classes", "/" + school + "/roster?role=student"} {
		body := get(path, 403)
		if strings.Contains(body, student) || strings.Contains(body, class) || strings.Contains(body, school) {
			t.Errorf("forbidden path %s leaks private identifiers: %s", path, body)
		}
	}
	call(true, http.MethodPatch, "/"+school, `{"name":"Forbidden name"}`, 403)
	call(true, http.MethodPatch, "/"+school+"/classes/"+class, `{"name":"Forbidden class"}`, 403)
	if got := value(`SELECT name FROM schools WHERE id=$1`, school); got != "School A" {
		t.Errorf("denied school patch persisted: %s", got)
	}
	if got := value(`SELECT name FROM classes WHERE id=$1`, class); got != "Class A1" {
		t.Errorf("denied class patch persisted: %s", got)
	}
	check(get("/"+otherSchool+"/roster?role=student", 200), foreignStudent, student)
	exec(`UPDATE school_memberships SET status='active' WHERE school_id=$1 AND user_id=$2`, school, supervisor)
	check(get("/"+school+"/roster?role=student", 200), student, foreignStudent)

	// The same real supervisor session must not promote its class-only grant
	// to a school-wide assignment privilege merely because membership is active.
	foreignClassInSchool := value(`INSERT INTO classes(school_id,code,name,status) VALUES($1,'R-B2','Class B2','active') RETURNING id::text`, otherSchool)
	// Exercise class-scoped assignment permission with an actual published
	// definition, not a dangling assessment summary or missing contract.
	pathID := value(`INSERT INTO paths(code,name,status) VALUES('REVOKE-P','Revocation path','active') RETURNING id::text`)
	contractID := value(`INSERT INTO school_contracts(school_id,status) VALUES($1,'active') RETURNING id::text`, otherSchool)
	exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SCHOOL_ASSESSMENTS',true)`, contractID)
	assessmentID := value(`INSERT INTO assessments(assessment_code,owner_type,owner_school_id,created_by,workflow_status,current_version,published_version,is_published,is_visible) VALUES('REVOKE-ASM','school',$1,$2,'approved',1,1,true,true) RETURNING id::text`, otherSchool, supervisor)
	exec(`INSERT INTO assessment_versions(assessment_id,version,title,path_id,assessment_kind,normal_mode,access_type,version_status,published_at) VALUES($1,1,'Revocation assessment',$2,'normal','exam','private','published',now())`, assessmentID, pathID)
	assignmentCall := func(method, path, body string, want int) string {
		t.Helper()
		req := httptest.NewRequest(method, "/api/v1/"+path, bytes.NewBufferString(body)).WithContext(ctx)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("X-CSRF-Token", csrf)
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		w := httptest.NewRecorder()
		server.Handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Errorf("%s %s: %d want %d: %s", method, path, w.Code, want, w.Body.String())
		}
		if got := w.Header().Get("Cache-Control"); got != "private, no-store" {
			t.Errorf("%s %s private assignment cache=%q", method, path, got)
		}
		return w.Body.String()
	}
	assignPath := "assessments/" + assessmentID + "/assignments"
	assignBody := func(classID string) string {
		return `{"schoolId":"` + otherSchool + `","classIds":["` + classID + `"]}`
	}
	assignmentCall(http.MethodPost, assignPath, assignBody(foreignClassInSchool), 409)
	assignmentCall(http.MethodPost, assignPath, assignBody(otherClass), 201)
	assignmentID := value(`SELECT id::text FROM assessment_assignments WHERE assessment_id=$1`, assessmentID)
	if got := value(`SELECT count(*)::text FROM assessment_assignments WHERE assessment_id=$1`, assessmentID); got != "1" {
		t.Errorf("denied assignment write created extra row: %s", got)
	}
	if body := assignmentCall(http.MethodGet, assignPath, "", 200); !strings.Contains(body, assignmentID) {
		t.Errorf("missing own assignment: %s", body)
	}
	exec(`UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2`, otherSchool, supervisor)
	assignmentCall(http.MethodPost, assignPath, assignBody(otherClass), 409)
	assignmentCall(http.MethodPost, "assessment-assignments/"+assignmentID+"/status", `{"status":"closed"}`, 409)
	if body := assignmentCall(http.MethodGet, assignPath, "", 200); strings.Contains(body, assignmentID) {
		t.Errorf("revoked assignment leaked: %s", body)
	}
	if got := value(`SELECT count(*)::text FROM assessment_assignments WHERE assessment_id=$1`, assessmentID); got != "1" {
		t.Errorf("revoked creation changed assignment count: %s", got)
	}
	if got := value(`SELECT status FROM assessment_assignments WHERE id=$1`, assignmentID); got != "active" {
		t.Errorf("denied status changed assignment: %s", got)
	}
	exec(`UPDATE school_memberships SET status='active' WHERE school_id=$1 AND user_id=$2`, otherSchool, supervisor)
	if body := assignmentCall(http.MethodGet, assignPath, "", 200); !strings.Contains(body, assignmentID) {
		t.Errorf("restored assignment unavailable: %s", body)
	}
}
