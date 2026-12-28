package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestSchoolAssessmentDeliveryMutationHTTPPostgres(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	id := func(n int) string { return fmt.Sprintf("33000000-0000-4000-8000-%012d", n) }
	school, contract, classA, classB := id(1), id(2), id(3), id(4)
	path, subject, questionID := id(5), id(6), id(7)
	supA, supB, supSchool, director, admin, student := id(11), id(12), id(13), id(14), id(15), id(16)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO schools(id,code,name) VALUES($1,'DEL-S','School')`, school)
	exec(`INSERT INTO classes(id,school_id,code,name) VALUES($1,$3,'DEL-A','A'),($2,$3,'DEL-B','B')`, classA, classB, school)
	exec(`INSERT INTO paths(id,code,name) VALUES($1,'DEL-P','Path')`, path)
	exec(`INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'DEL-S','Subject')`, subject, path)
	for n, role := range map[int]string{11: "supervisor", 12: "supervisor", 13: "supervisor", 14: "school_admin", 15: "admin", 16: "student"} {
		exec(`INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'Fixture','x')`, id(n), fmt.Sprintf("delivery%d@example.invalid", n))
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,$2)`, id(n), role)
	}
	exec(`INSERT INTO school_memberships(school_id,user_id,role) VALUES($1,$2,'supervisor'),($1,$3,'supervisor'),($1,$4,'supervisor'),($1,$5,'school_admin'),($1,$6,'student')`, school, supA, supB, supSchool, director, student)
	exec(`INSERT INTO school_membership_permissions(membership_id,permission) SELECT id,'SCHOOL_ASSESSMENTS_MANAGE' FROM school_memberships WHERE user_id=$1`, director)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1,$2,'class',$5,'active'),($1,$3,'class',$6,'active'),($1,$4,'school',NULL,'active')`, school, supA, supB, supSchool, classA, classB)
	exec(`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1,$2,'active')`, classB, student)
	exec(`INSERT INTO school_contracts(id,school_id,status) VALUES($1,$2,'active')`, contract, school)
	exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SCHOOL_ASSESSMENTS',true),($1,'QUESTION_BANK',true)`, contract)
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `INSERT INTO questions(id,path_id,subject_id,question_code,workflow_status,owner_type) VALUES($1,$2,$3,'DEL-Q','approved','platform')`, questionID, path, subject); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1,1,'mcq','Question',0)`, questionID); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,1,0,'a'),($1,1,1,'b')`, questionID); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	r := New(db, operationspg.NewAuditWriter())
	svc := assessmentapp.NewService(r)
	request := func(actor string, role identity.Role, method, url string, data any, want int) *httptest.ResponseRecorder {
		t.Helper()
		handler := assessmenthttp.New(svc, placementAuthorityHTTPAuth{identity.User{ID: actor, Status: "active", Roles: []identity.Role{role}}})
		raw, _ := json.Marshal(data)
		req := httptest.NewRequest(method, url, strings.NewReader(string(raw)))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("%s %s %s got %d want %d: %s", role, method, url, rec.Code, want, rec.Body.String())
		}
		return rec
	}
	write := func(code string) map[string]any {
		return map[string]any{"code": code, "ownerType": "school", "ownerSchoolId": school, "isVisible": false,
			"version":   map[string]any{"title": code, "pathId": path, "subjectId": subject, "kind": "normal", "normalMode": "exam", "accessType": "private", "maxAttempts": 2, "passingScore": 60, "optionLayout": "auto", "presentation": map[string]any{}},
			"questions": []map[string]any{{"questionId": questionID, "questionVersion": 1, "points": 1, "sortOrder": 0}}}
	}
	create := func(actor string, role identity.Role, code string) assessment.Assessment {
		t.Helper()
		rec := request(actor, role, http.MethodPost, "/", write(code), 201)
		var result struct{ Assessment assessment.Assessment }
		if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil || result.Assessment.ID == "" {
			t.Fatalf("create: %v %s", err, rec.Body.String())
		}
		return result.Assessment
	}
	get := func(aid string) assessment.Assessment {
		t.Helper()
		a, err := r.Get(ctx, aid)
		if err != nil {
			t.Fatal(err)
		}
		return a
	}
	published := func(code string) assessment.Assessment {
		t.Helper()
		a := create(supB, identity.RoleSupervisor, code)
		request(supB, identity.RoleSupervisor, http.MethodPost, "/"+a.ID+"/school-publication", map[string]any{"expectedRevision": a.Revision, "classIds": []string{classB}}, 200)
		return get(a.ID)
	}
	deny := func(a assessment.Assessment, method, suffix string, payload map[string]any) {
		t.Helper()
		payload["expectedRevision"] = a.Revision
		request(supA, identity.RoleSupervisor, method, "/"+a.ID+suffix, payload, 409)
		b := get(a.ID)
		if b.Revision != a.Revision || b.CurrentVersion != a.CurrentVersion || b.WorkflowStatus != a.WorkflowStatus || b.IsPublished != a.IsPublished || b.IsVisible != a.IsVisible {
			t.Errorf("denied mutation was persisted: before=%+v after=%+v", a, b)
		}
	}
	for _, tc := range []struct {
		code, suffix string
		data         map[string]any
	}{
		{"ARCHIVE", "/workflow", map[string]any{"status": "archived"}},
		{"DEMOTE", "/workflow", map[string]any{"status": "draft"}},
		{"HIDE", "/visibility", map[string]any{"isVisible": false}},
		{"UNPUBLISH", "/publication", map[string]any{"published": false}},
		{"SHOW", "/visibility", map[string]any{"isVisible": true}},
		{"REPUBLISH", "/publication", map[string]any{"published": true}},
	} {
		a := published(tc.code)
		deny(a, http.MethodPost, tc.suffix, tc.data)
		request(supA, identity.RoleSupervisor, http.MethodGet, "/"+a.ID, nil, 200) // historical definition read unchanged
	}
	a := published("AFTER-DEMOTION")
	request(director, identity.RoleSchoolAdmin, http.MethodPost, "/"+a.ID+"/workflow", map[string]any{"expectedRevision": a.Revision, "status": "draft"}, 200)
	a = get(a.ID)
	deny(a, http.MethodPatch, "", write("EDITED"))
	// Individual delivery and scheduled live-session audiences receive the same protection.
	b := published("EXPLICIT-STUDENT")
	exec(`DELETE FROM assessment_assignment_classes WHERE assignment_id IN (SELECT id FROM assessment_assignments WHERE assessment_id=$1)`, b.ID)
	exec(`INSERT INTO assessment_assignment_users(assignment_id,user_id) SELECT id,$2 FROM assessment_assignments WHERE assessment_id=$1`, b.ID, student)
	deny(b, http.MethodPost, "/visibility", map[string]any{"isVisible": false})
	c := published("LIVE-SESSION")
	exec(`UPDATE assessment_assignments SET status='closed' WHERE assessment_id=$1`, c.ID)
	exec(`INSERT INTO assessment_sessions(assessment_id,assessment_version,channel,session_code,school_id,class_id,created_by) VALUES($1,$2,'live','DEL-LIVE',$3,$4,$5)`, c.ID, c.CurrentVersion, school, classB, supB)
	deny(c, http.MethodPost, "/publication", map[string]any{"published": false})
	d := published("WHOLE-SCHOOL")
	exec(`UPDATE assessment_assignments SET targets_entire_school=true WHERE assessment_id=$1`, d.ID)
	deny(d, http.MethodPost, "/visibility", map[string]any{"isVisible": false})
	// Authorized school-wide actors and the exact assigned supervisor still manage assessments.
	for n, actor := range []struct {
		id   string
		role identity.Role
	}{{supB, identity.RoleSupervisor}, {supSchool, identity.RoleSupervisor}, {director, identity.RoleSchoolAdmin}, {admin, identity.RoleAdmin}} {
		q := published(fmt.Sprintf("ALLOWED-%d", n))
		request(actor.id, actor.role, http.MethodPost, "/"+q.ID+"/visibility", map[string]any{"expectedRevision": q.Revision, "isVisible": false}, 200)
	}
	unassigned := create(supA, identity.RoleSupervisor, "UNASSIGNED")
	edit := write("UNASSIGNED-EDIT")
	edit["expectedRevision"] = unassigned.Revision
	request(supA, identity.RoleSupervisor, http.MethodPatch, "/"+unassigned.ID, edit, 200)
	closed := published("HISTORY")
	exec(`UPDATE assessment_assignments SET status='closed' WHERE assessment_id=$1`, closed.ID)
	request(supA, identity.RoleSupervisor, http.MethodGet, "/"+closed.ID, nil, 200)
	request(supA, identity.RoleSupervisor, http.MethodPost, "/"+closed.ID+"/visibility", map[string]any{"expectedRevision": closed.Revision, "isVisible": false}, 200)
}
