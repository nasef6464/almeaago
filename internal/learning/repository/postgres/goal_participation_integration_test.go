package postgres

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	learninghttp "github.com/nasef6464/almeaago/internal/learning/transport/http"
)

type participationTestAuth struct{ shadowFixtureAuth }

func (participationTestAuth) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "synthetic-csrf" {
		return errors.New("invalid fixture token")
	}
	return nil
}

func TestGoalParticipationHTTPPostgres(t *testing.T) {
	f := newEvidenceFixture(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := f.db.Exec(f.ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	for _, table := range []string{"users", "user_roles", "paths", "subjects", "levels", "readiness_goal_versions", "readiness_goal_skills", "readiness_goal_participations", "readiness_goal_participation_revisions"} {
		exec("CREATE TABLE " + table + " (LIKE public." + table + " INCLUDING ALL)")
	}
	const goal = "76000000-0000-4000-8000-000000000001"
	const author = "76000000-0000-4000-8000-000000000002"
	for _, learner := range []string{evidenceStudent, evidenceOtherStudent} {
		exec("INSERT INTO users(id,email,name,password_hash) VALUES ($1,$2,'Student','synthetic')", learner, learner+"@example.invalid")
		exec("INSERT INTO user_roles(user_id,role) VALUES ($1,'student')", learner)
	}
	exec("INSERT INTO paths(id,code,name) VALUES ($1,'participation','Goal path')", evidencePath)
	exec("INSERT INTO subjects(id,path_id,code,name) VALUES ($1,$2,'scope','Subject')", evidenceSubject, evidencePath)
	exec(`INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days,published_at,published_by)
		VALUES ($1,'v1',$2,'pilot',1,30,$3,$4),($1,'draft',$2,'pilot',1,30,NULL,NULL)`, goal, evidencePath, f.now.Add(-time.Hour), author)
	exec(`INSERT INTO readiness_goal_skills(goal_id,version,skill_id,subject_id,weight)
		VALUES ($1,'v1',$2,$3,1),($1,'draft',$2,$3,1)`, goal, evidenceSkill, evidenceSubject)
	auth := participationTestAuth{shadowFixtureAuth{sessions: map[string]identity.User{
		"learner": {ID: evidenceStudent, Roles: []identity.Role{identity.RoleStudent}},
		"other":   {ID: evidenceOtherStudent, Roles: []identity.Role{identity.RoleStudent}},
		"teacher": {ID: author, Roles: []identity.Role{identity.RoleTeacher}},
	}}}
	open := learninghttp.NewMasteryWithParticipation(nil, nil, nil, learningapp.NewGoalParticipationService(f.repo, true), auth)
	closed := learninghttp.NewMasteryWithParticipation(nil, nil, nil, learningapp.NewGoalParticipationService(f.repo, false), auth)
	const endpoint = "/goal-participation"
	const query = endpoint + "?goalId=" + goal + "&version=v1"
	data := `{"pathId":"` + evidencePath + `","goalId":"` + goal + `","goalVersion":"v1","noticeVersion":"independent-goal-pilot-v1"}`
	var explicitRevision string
	call := func(handler http.Handler, method, target, token, csrf, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, target, strings.NewReader(body))
		if token != "" {
			req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: token})
		}
		req.Header.Set("X-CSRF-Token", csrf)
		if method == "PUT" || method == "DELETE" {
			expected := explicitRevision
			if expected == "" && (token == "learner" || token == "other") {
				probe := httptest.NewRequest("GET", endpoint, nil)
				probe.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: token})
				rec := httptest.NewRecorder()
				handler.ServeHTTP(rec, probe)
				var state learning.GoalParticipationPage
				if err := json.Unmarshal(rec.Body.Bytes(), &state); err != nil || state.Revision == "" {
					t.Fatalf("missing precondition: %v %s", err, rec.Body)
				}
				expected = state.Revision
			}
			req.Header.Set("If-Match", "\""+expected+"\"")
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != status || rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("%s %s got %d, want %d: %s", method, target, rec.Code, status, rec.Body)
		}
		return rec
	}
	list := func(handler http.Handler, token string) learning.GoalParticipationPage {
		t.Helper()
		var page learning.GoalParticipationPage
		rec := call(handler, "GET", endpoint, token, "", "", 200)
		if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil || page.Items == nil {
			t.Fatalf("bad participation list: %v %s", err, rec.Body)
		}
		return page
	}
	if page := list(open, "learner"); len(page.Items) != 0 || !page.Accepting || page.NoticeVersion == "" {
		t.Fatalf("reading must not auto-enroll: %+v", page)
	}
	call(open, "GET", endpoint, "", "", "", 401)
	call(open, "PUT", endpoint, "teacher", "synthetic-csrf", data, 403)
	call(open, "PUT", endpoint, "learner", "", data, 403)
	call(open, "PUT", endpoint, "learner", "synthetic-csrf", strings.Replace(data, `"v1"`, `"draft"`, 1), 404)
	call(open, "PUT", endpoint, "learner", "synthetic-csrf", strings.Replace(data, "independent-goal-pilot-v1", "stale", 1), 400)
	call(open, "PUT", endpoint, "learner", "synthetic-csrf", strings.Replace(data, "{", `{"studentId":"`+evidenceOtherStudent+`",`, 1), 400)
	call(closed, "PUT", endpoint, "learner", "synthetic-csrf", data, 404)
	call(open, "PUT", endpoint, "learner", "synthetic-csrf", data, 204)
	initial := list(open, "learner")
	if len(initial.Items) != 1 || initial.Items[0].GoalVersion != "v1" || initial.Items[0].PathID != evidencePath {
		t.Fatalf("exact published association missing: %+v", initial)
	}
	firstJoin := initial.Items[0].EnrolledAt
	joinedRevision := initial.Revision
	call(open, "PUT", endpoint, "learner", "synthetic-csrf", data, 204)
	if current := list(open, "learner"); len(current.Items) != 1 || !current.Items[0].EnrolledAt.Equal(firstJoin) {
		t.Fatalf("retry changed initial join window: %+v", current)
	}
	call(open, "DELETE", query, "other", "synthetic-csrf", "", 204)
	if len(list(open, "other").Items) != 0 || len(list(open, "learner").Items) != 1 {
		t.Fatal("another account altered enrollment")
	}
	exec("UPDATE paths SET name='Private renamed path', presentation=jsonb_build_object('isVisible',false)")
	call(open, "PUT", endpoint, "other", "synthetic-csrf", data, 404)
	if current := list(closed, "learner"); current.Accepting || len(current.Items) != 1 || current.Items[0].PathName != "Goal path" {
		t.Fatalf("disabled acceptance or a hidden path must retain withdrawal access: %+v", current)
	}
	call(closed, "DELETE", query, "learner", "", "", 403)
	call(closed, "DELETE", query, "learner", "synthetic-csrf", "", 204)
	call(closed, "DELETE", query, "learner", "synthetic-csrf", "", 204)
	if len(list(closed, "learner").Items) != 0 {
		t.Fatal("withdrawal was not persisted")
	}
	withdrawnRevision := list(closed, "learner").Revision
	exec("UPDATE paths SET presentation='{}'")
	explicitRevision = joinedRevision
	call(open, "PUT", endpoint, "learner", "synthetic-csrf", data, 412)
	explicitRevision = ""
	call(open, "PUT", endpoint, "learner", "synthetic-csrf", data, 204)
	if current := list(open, "learner"); len(current.Items) != 1 || !current.Items[0].EnrolledAt.After(firstJoin) {
		t.Fatalf("an explicit rejoin must start a new window: %+v", current)
	}
	explicitRevision = withdrawnRevision
	call(open, "DELETE", query, "learner", "synthetic-csrf", "", 412)
	explicitRevision = ""
	if len(list(open, "learner").Items) != 1 {
		t.Fatal("a delayed withdrawal reversed a newer opt-in")
	}
	exec("DELETE FROM user_roles WHERE user_id=$1", evidenceStudent)
	call(open, "GET", endpoint, "learner", "", "", 403)
}
