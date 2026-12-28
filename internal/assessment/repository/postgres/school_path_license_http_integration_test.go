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
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	orghttp "github.com/nasef6464/almeaago/internal/organizations/transport/http"
)

func TestSchoolAssessmentPathLicenseHTTPPostgres(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	id := func(n int) string { return fmt.Sprintf("32000000-0000-4000-8000-%012d", n) }
	school, contract, class := id(1), id(2), id(3)
	root, path, other, subject, otherSubject := id(4), id(5), id(6), id(7), id(8)
	teacher, supervisor, director, admin := id(9), id(10), id(11), id(12)
	questionID, otherQuestion := id(13), id(14)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO schools(id,code,name) VALUES($1,'LIC-S','School')`, school)
	exec(`INSERT INTO classes(id,school_id,code,name) VALUES($1,$2,'LIC-C','Class')`, class, school)
	exec(`INSERT INTO paths(id,code,name,parent_path_id) VALUES($1,'LIC-P','Root',NULL),($2,'LIC-CH','Child',$1),($3,'LIC-O','Other',NULL)`, root, path, other)
	exec(`INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'LIC-S','Licensed'),($3,$4,'LIC-OS','Other')`, subject, path, otherSubject, other)
	for n, role := range map[int]string{9: "teacher", 10: "supervisor", 11: "school_admin", 12: "admin"} {
		exec(`INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'Fixture','x')`, id(n), fmt.Sprintf("license%d@example.invalid", n))
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,$2)`, id(n), role)
	}
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$2,'teacher','active'),($1,$3,'supervisor','active'),($1,$4,'school_admin','active')`, school, teacher, supervisor, director)
	exec(`INSERT INTO school_membership_permissions(membership_id,permission) SELECT id,'SCHOOL_ASSESSMENTS_MANAGE' FROM school_memberships WHERE user_id=$1`, director)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1,$2,'class',$3,'active')`, school, supervisor, class)
	exec(`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status) VALUES($1,$2,$3,$4,'active'),($1,$2,$3,$5,'active')`, school, teacher, class, subject, otherSubject)
	exec(`INSERT INTO school_contracts(id,school_id,status,metadata) VALUES($1,$2,'active',jsonb_build_object('allowedPaths',jsonb_build_array($3::text)))`, contract, school, root)
	exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SCHOOL_ASSESSMENTS',true),($1,'QUESTION_BANK',true)`, contract)
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `INSERT INTO questions(id,path_id,subject_id,question_code,workflow_status,owner_type) VALUES($1,$2,$3,'LIC-Q','approved','platform'),($4,$5,$6,'LIC-OQ','approved','platform')`, questionID, path, subject, otherQuestion, other, otherSubject); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1,1,'mcq','Licensed question',0),($2,1,'mcq','Other question',0)`, questionID, otherQuestion); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,1,0,'a'),($1,1,1,'b'),($2,1,0,'a'),($2,1,1,'b')`, questionID, otherQuestion); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	r := New(db, operationspg.NewAuditWriter())
	svc := assessmentapp.NewService(r)
	legacy := orgapp.NewService(orgpg.New(db, operationspg.NewAuditWriter()))
	request := func(actor string, role identity.Role, method, url string, data any, legacyRoute bool, key string, want int) *httptest.ResponseRecorder {
		t.Helper()
		auth := placementAuthorityHTTPAuth{identity.User{ID: actor, Status: "active", Roles: []identity.Role{role}}}
		handler := assessmenthttp.New(svc, auth)
		if legacyRoute {
			handler = orghttp.NewLegacy(legacy, auth)
		}
		raw, _ := json.Marshal(data)
		req := httptest.NewRequest(method, url, strings.NewReader(string(raw)))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Idempotency-Key", key)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("%s %s %s got %d want %d: %s", role, method, url, rec.Code, want, rec.Body.String())
		}
		return rec
	}
	write := func(code, p, s, q string, teacherBound bool) map[string]any {
		out := map[string]any{"code": code, "ownerType": "school", "ownerSchoolId": school, "isVisible": false,
			"version":   map[string]any{"title": code, "pathId": p, "subjectId": s, "kind": "normal", "normalMode": "exam", "accessType": "private", "maxAttempts": 2, "passingScore": 60, "optionLayout": "auto", "presentation": map[string]any{}},
			"questions": []map[string]any{{"questionId": q, "questionVersion": 1, "points": 1, "sortOrder": 0}}}
		if teacherBound {
			out["ownerType"] = "teacher"
			out["ownerSchoolId"] = ""
			out["ownerUserId"] = teacher
			out["schoolDraftSchoolId"] = school
		}
		return out
	}
	create := func(actor string, role identity.Role, data map[string]any, want int) assessment.Assessment {
		t.Helper()
		rec := request(actor, role, http.MethodPost, "/", data, false, "", want)
		var body struct{ Assessment assessment.Assessment }
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		return body.Assessment
	}
	create(teacher, identity.RoleTeacher, write("teacher-unlicensed", other, otherSubject, otherQuestion, true), 409)
	create(supervisor, identity.RoleSupervisor, write("supervisor-unlicensed", other, otherSubject, otherQuestion, false), 409)
	create(director, identity.RoleSchoolAdmin, write("director-unlicensed", other, otherSubject, otherQuestion, false), 409)
	personal := write("personal-unlicensed", other, otherSubject, otherQuestion, true)
	delete(personal, "schoolDraftSchoolId")
	if got := create(teacher, identity.RoleTeacher, personal, 201); got.ID == "" {
		t.Fatal("personal teacher path should remain independent")
	}
	if got := create(admin, identity.RoleAdmin, write("admin-unlicensed", other, otherSubject, otherQuestion, false), 201); got.ID == "" {
		t.Fatal("platform admin school draft override failed")
	}
	teacherDraft := create(teacher, identity.RoleTeacher, write("teacher-licensed", path, subject, questionID, true), 201)
	supervisorDraft := create(supervisor, identity.RoleSupervisor, write("supervisor-licensed", path, subject, questionID, false), 201)
	directorDraft := create(director, identity.RoleSchoolAdmin, write("director-licensed", path, subject, questionID, false), 201)
	if teacherDraft.ID == "" || supervisorDraft.ID == "" || directorDraft.ID == "" {
		t.Fatal("licensed parent path should authorize child path")
	}
	legacyURL := "/director/schools/" + school + "/academic/assessments"
	legacyPayload := func(p, s, q string) map[string]any {
		return map[string]any{"title": "Legacy class test", "classId": class, "targetScope": "class", "pathId": p, "subjectId": s, "questionIds": []string{q}}
	}
	request(director, identity.RoleSchoolAdmin, http.MethodPost, legacyURL, legacyPayload(other, otherSubject, otherQuestion), true, id(21), 404)
	request(director, identity.RoleSchoolAdmin, http.MethodPost, legacyURL, legacyPayload(path, subject, questionID), true, id(22), 201)
	legacyQuestionsURL := "/director/schools/" + school + "/academic/available-questions?pathId=" + other + "&subjectId=" + otherSubject
	legacyDenied := request(director, identity.RoleSchoolAdmin, http.MethodGet, legacyQuestionsURL, nil, true, "", 200)
	if strings.Contains(legacyDenied.Body.String(), "LIC-OQ") {
		t.Error("legacy picker leaked unlicensed path")
	}

	// A draft created under yesterday's terms cannot be edited or published
	// after the owner removes its licensed path. Persisted records survive.
	exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, other)
	for _, tc := range []struct {
		actor string
		role  identity.Role
		draft assessment.Assessment
	}{
		{teacher, identity.RoleTeacher, teacherDraft}, {supervisor, identity.RoleSupervisor, supervisorDraft}, {director, identity.RoleSchoolAdmin, directorDraft}} {
		edit := write("unchanged", path, subject, questionID, tc.role == identity.RoleTeacher)
		delete(edit, "schoolDraftSchoolId")
		edit["expectedRevision"] = tc.draft.Revision
		request(tc.actor, tc.role, http.MethodPatch, "/"+tc.draft.ID, edit, false, "", 409)
		if got, err := r.Get(ctx, tc.draft.ID); err != nil || got.Revision != tc.draft.Revision || got.IsPublished {
			t.Errorf("denied edit changed history: %+v %v", got, err)
		}
	}
	// Refresh revision to exercise publication independently from edit; the RED
	// baseline may have mutated the drafts, already detected above.
	for _, draft := range []*assessment.Assessment{&teacherDraft, &supervisorDraft, &directorDraft} {
		current, err := r.Get(ctx, draft.ID)
		if err != nil {
			t.Fatal(err)
		}
		*draft = current
	}
	for _, tc := range []struct {
		actor string
		role  identity.Role
		draft assessment.Assessment
	}{
		{teacher, identity.RoleTeacher, teacherDraft}, {supervisor, identity.RoleSupervisor, supervisorDraft}} {
		request(tc.actor, tc.role, http.MethodPost, "/"+tc.draft.ID+"/school-publication", map[string]any{"expectedRevision": tc.draft.Revision, "classIds": []string{class}}, false, "", 409)
	}
	// Generic school publication has the same gate, not just the special class route.
	exec(`UPDATE assessments SET workflow_status='approved' WHERE id=$1`, directorDraft.ID)
	request(director, identity.RoleSchoolAdmin, http.MethodPost, "/"+directorDraft.ID+"/publication", map[string]any{"expectedRevision": directorDraft.Revision, "published": true}, false, "", 409)
	exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, root)
	request(teacher, identity.RoleTeacher, http.MethodPost, "/"+teacherDraft.ID+"/school-publication", map[string]any{"expectedRevision": teacherDraft.Revision, "classIds": []string{class}}, false, "", 200)
	request(supervisor, identity.RoleSupervisor, http.MethodPost, "/"+supervisorDraft.ID+"/school-publication", map[string]any{"expectedRevision": supervisorDraft.Revision, "classIds": []string{class}}, false, "", 200)
	request(director, identity.RoleSchoolAdmin, http.MethodPost, "/"+directorDraft.ID+"/publication", map[string]any{"expectedRevision": directorDraft.Revision, "published": true}, false, "", 200)
	// Licensing is a write gate, not retroactive loss of historical definitions.
	exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, other)
	request(teacher, identity.RoleTeacher, http.MethodGet, "/"+teacherDraft.ID, nil, false, "", 200)
	request(director, identity.RoleSchoolAdmin, http.MethodGet, "/"+directorDraft.ID, nil, false, "", 200)
}
