package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestSchoolBoundAdditionalAssignmentHTTPPostgres(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	id := func(n int) string { return fmt.Sprintf("34000000-0000-4000-8000-%012d", n) }
	school, other, contract, otherContract := id(1), id(2), id(3), id(4)
	classA, classB, classC := id(5), id(6), id(7)
	path, otherPath, subject, otherSubject, question := id(8), id(9), id(10), id(11), id(12)
	teacher, otherTeacher, supervisor, director, admin := id(20), id(21), id(22), id(23), id(24)
	studentA, studentB, studentC, inactiveStudent := id(30), id(31), id(32), id(33)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO schools(id,code,name) VALUES($1,'ASS-A','A'),($2,'ASS-B','B')`, school, other)
	exec(`INSERT INTO classes(id,school_id,code,name) VALUES($1,$4,'ASS-A','A'),($2,$4,'ASS-B','B'),($3,$5,'ASS-C','C')`, classA, classB, classC, school, other)
	exec(`INSERT INTO paths(id,code,name) VALUES($1,'ASS-P','Path'),($2,'ASS-O','Other')`, path, otherPath)
	exec(`INSERT INTO subjects(id,path_id,code,name) VALUES($1,$3,'ASS-S','Subject'),($2,$3,'ASS-O','Other subject')`, subject, otherSubject, path)
	for n, role := range map[int]string{20: "teacher", 21: "teacher", 22: "supervisor", 23: "school_admin", 24: "admin", 30: "student", 31: "student", 32: "student", 33: "student"} {
		exec(`INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'Fixture','x')`, id(n), fmt.Sprintf("assignment%d@example.invalid", n))
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,$2)`, id(n), role)
	}
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES
	($1,$3,'teacher','active'),($2,$3,'teacher','active'),($1,$4,'teacher','active'),
	($1,$5,'supervisor','active'),($1,$6,'school_admin','active'),
	($1,$7,'student','active'),($1,$8,'student','active'),($2,$9,'student','active'),($1,$10,'student','revoked')`, school, other, teacher, otherTeacher, supervisor, director, studentA, studentB, studentC, inactiveStudent)
	exec(`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1,$4,'active'),($2,$5,'active'),($3,$6,'active'),($1,$7,'active')`, classA, classB, classC, studentA, studentB, studentC, inactiveStudent)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1,$2,'class',$3,'active')`, school, supervisor, classA)
	exec(`INSERT INTO school_membership_permissions(membership_id,permission) SELECT id,'SCHOOL_ASSESSMENTS_MANAGE' FROM school_memberships WHERE user_id=$1`, director)
	exec(`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status) VALUES
	($1,$3,$5,$8,'active'),($1,$3,$6,$9,'active'),($2,$3,$7,$8,'active'),($1,$4,$5,$8,'active')`, school, other, teacher, otherTeacher, classA, classB, classC, subject, otherSubject)
	exec(`INSERT INTO school_contracts(id,school_id,status,metadata) VALUES($1,$3,'active',jsonb_build_object('allowedPaths',jsonb_build_array($5::text))),($2,$4,'active','{}')`, contract, otherContract, school, other, path)
	exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SCHOOL_ASSESSMENTS',true),($2,'SCHOOL_ASSESSMENTS',true)`, contract, otherContract)
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `INSERT INTO questions(id,path_id,subject_id,question_code,workflow_status,owner_type) VALUES($1,$2,$3,'ASS-Q','approved','platform')`, question, path, subject); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1,1,'mcq','Question',0)`, question); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,1,0,'a'),($1,1,1,'b')`, question); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	r := New(db, operationspg.NewAuditWriter())
	defs, assignments := assessmentapp.NewService(r), assessmentapp.NewAssignmentService(r)
	request := func(actor string, role identity.Role, method, url string, data any, want int) *httptest.ResponseRecorder {
		t.Helper()
		h := assessmenthttp.NewWithAssignments(defs, placementAuthorityHTTPAuth{identity.User{ID: actor, Status: "active", Roles: []identity.Role{role}}}, assignments)
		raw, _ := json.Marshal(data)
		req := httptest.NewRequest(method, url, strings.NewReader(string(raw)))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("%s %s %s got %d want %d: %s", role, method, url, rec.Code, want, rec.Body.String())
		}
		return rec
	}
	create := func(actor string, role identity.Role, code string, bound bool) assessment.Assessment {
		t.Helper()
		data := map[string]any{"code": code, "ownerType": "school", "ownerSchoolId": school, "isVisible": false, "version": map[string]any{
			"title": code, "description": "تعليمات الإصدار المنشور للطالب", "pathId": path, "subjectId": subject, "kind": "normal", "normalMode": "exam", "accessType": "private", "maxAttempts": 2, "passingScore": 60, "optionLayout": "auto", "presentation": map[string]any{}},
			"questions": []map[string]any{{"questionId": question, "questionVersion": 1, "points": 1, "sortOrder": 0}}}
		if role == identity.RoleTeacher {
			data["ownerType"] = "teacher"
			data["ownerSchoolId"] = ""
			data["ownerUserId"] = actor
			if bound {
				data["schoolDraftSchoolId"] = school
			}
		}
		rec := request(actor, role, http.MethodPost, "/", data, 201)
		var result struct{ Assessment assessment.Assessment }
		if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil || result.Assessment.ID == "" {
			t.Fatalf("create: %v %s", err, rec.Body.String())
		}
		return result.Assessment
	}
	publish := func(actor string, role identity.Role, draft assessment.Assessment) {
		t.Helper()
		request(actor, role, http.MethodPost, "/"+draft.ID+"/school-publication", map[string]any{"expectedRevision": draft.Revision, "classIds": []string{classA}}, 200)
	}
	assign := func(actor string, role identity.Role, aid, targetSchool string, classes, users []string, want int) assessment.Assignment {
		t.Helper()
		rec := request(actor, role, http.MethodPost, "/"+aid+"/assignments", map[string]any{"schoolId": targetSchool, "classIds": classes, "userIds": users}, want)
		var result struct{ Assignment assessment.Assignment }
		if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result.Assignment
	}
	draft := create(teacher, identity.RoleTeacher, "TEACHER-BOUND", true)
	publish(teacher, identity.RoleTeacher, draft)
	individual := assign(teacher, identity.RoleTeacher, draft.ID, school, nil, []string{studentA}, 201)
	if individual.ID == "" || len(individual.UserIDs) != 1 || individual.UserIDs[0] != studentA || len(individual.ClassIDs) != 0 {
		t.Errorf("not an individual assignment: %+v", individual)
	}
	for _, tc := range []struct {
		actor          string
		role           identity.Role
		school         string
		classes, users []string
	}{
		{teacher, identity.RoleTeacher, other, []string{classC}, nil},
		{teacher, identity.RoleTeacher, school, []string{classB}, nil},
		{teacher, identity.RoleTeacher, school, nil, []string{studentB}},
		{teacher, identity.RoleTeacher, school, nil, []string{inactiveStudent}},
		{teacher, identity.RoleTeacher, school, []string{classA}, []string{studentB}},
		{otherTeacher, identity.RoleTeacher, school, []string{classA}, nil},
		{supervisor, identity.RoleSupervisor, school, []string{classA}, nil},
		{admin, identity.RoleAdmin, school, []string{classA}, nil},
	} {
		assign(tc.actor, tc.role, draft.ID, tc.school, tc.classes, tc.users, 409)
	}
	classAssignment := assign(teacher, identity.RoleTeacher, draft.ID, school, []string{classA}, nil, 201)
	if classAssignment.ID == "" || len(classAssignment.ClassIDs) != 1 || classAssignment.ClassIDs[0] != classA {
		t.Errorf("not class assignment: %+v", classAssignment)
	}
	// Mine is student-scoped, and only the eligible published pin exposes bounded instructions.
	mine := func(actor string, role identity.Role, want int) *httptest.ResponseRecorder {
		t.Helper()
		h := assessmenthttp.NewAssignments(assignments, placementAuthorityHTTPAuth{identity.User{ID: actor, Status: "active", Roles: []identity.Role{role}}})
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/mine?page=1&limit=30", nil))
		if rec.Code != want || rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("mine status/header: %d %s", rec.Code, rec.Header().Get("Cache-Control"))
		}
		return rec
	}
	if reply := mine(studentA, identity.RoleStudent, 200); !strings.Contains(reply.Body.String(), "تعليمات الإصدار المنشور للطالب") {
		t.Fatalf("missing instructions: %s", reply.Body.String())
	}
	for _, actor := range []string{studentB, studentC, inactiveStudent} {
		if strings.Contains(mine(actor, identity.RoleStudent, 200).Body.String(), "تعليمات الإصدار المنشور للطالب") {
			t.Fatal("instructions outside target")
		}
	}
	if strings.Contains(mine(teacher, identity.RoleTeacher, 403).Body.String(), "تعليمات الإصدار المنشور للطالب") {
		t.Fatal("teacher got learner instructions")
	}
	exec(`UPDATE assessment_versions SET description=$2 WHERE assessment_id=$1 AND version=1`, draft.ID, strings.Repeat("س", 4001))
	if strings.Contains(mine(studentA, identity.RoleStudent, 200).Body.String(), "instructions") {
		t.Fatal("oversized instructions returned")
	}
	exec(`UPDATE assessment_versions SET description=$2 WHERE assessment_id=$1 AND version=1`, draft.ID, "تعليمات الإصدار المنشور للطالب")
	assertInstructions := func(assignmentID, want string, mustExist bool) {
		t.Helper()
		var payload struct {
			Items []assessment.LearnerAssignment
		}
		reply := mine(studentA, identity.RoleStudent, 200)
		if err := json.Unmarshal(reply.Body.Bytes(), &payload); err != nil {
			t.Fatal(err)
		}
		for _, item := range payload.Items {
			if item.AssignmentID == assignmentID {
				if item.Instructions != want || item.AssessmentVersion != 1 {
					t.Fatalf("pinned assignment instructions: %+v, want %q", item, want)
				}
				return
			}
		}
		if mustExist {
			t.Fatalf("missing assignment %s", assignmentID)
		}
	}
	const publishedInstructions = "تعليمات الإصدار المنشور للطالب"
	assertInstructions(individual.ID, publishedInstructions, true)
	// New draft must never replace the instructions of a previously pinned version.
	exec(`INSERT INTO assessment_versions(assessment_id,version,title,description,path_id,subject_id,assessment_kind,normal_mode,access_type,version_status) VALUES($1,2,'Draft title','DRAFT_SECRET_TEXT',$2,$3,'normal','exam','private','draft')`, draft.ID, path, subject)
	exec(`UPDATE assessments SET current_version=2 WHERE id=$1`, draft.ID)
	assertInstructions(individual.ID, publishedInstructions, true)
	if strings.Contains(mine(studentA, identity.RoleStudent, 200).Body.String(), "DRAFT_SECRET_TEXT") {
		t.Fatal("new draft leaked")
	}
	exec(`UPDATE assessment_versions SET version_status='published',published_at=now() WHERE assessment_id=$1 AND version=2`, draft.ID)
	exec(`UPDATE assessment_versions SET version_status='superseded' WHERE assessment_id=$1 AND version=1`, draft.ID)
	exec(`UPDATE assessments SET published_version=2 WHERE id=$1`, draft.ID)
	assertInstructions(individual.ID, publishedInstructions, true)
	exec(`UPDATE assessments SET current_version=1,published_version=1 WHERE id=$1`, draft.ID)
	exec(`UPDATE assessment_versions SET version_status='published' WHERE assessment_id=$1 AND version=1`, draft.ID)
	exec(`DELETE FROM assessment_versions WHERE assessment_id=$1 AND version=2`, draft.ID)
	// License changes must not return instructions, even if historic list rules retain the row.
	exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, otherPath)
	assertInstructions(individual.ID, "", false)
	exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, path)
	exec(`UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1 AND module_code='SCHOOL_ASSESSMENTS'`, contract)
	assertInstructions(individual.ID, "", false)
	exec(`UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1 AND module_code='SCHOOL_ASSESSMENTS'`, contract)
	exec(`UPDATE assessment_assignments SET opens_at=now()+interval '1 day' WHERE id=$1`, individual.ID)
	assertInstructions(individual.ID, "", false)
	exec(`UPDATE assessment_assignments SET opens_at=NULL WHERE id=$1`, individual.ID)
	var preStartAttempts int
	if err := db.QueryRow(ctx, `SELECT count(*)::int FROM assessment_attempts WHERE assignment_id=$1 AND student_id=$2`, individual.ID, studentA).Scan(&preStartAttempts); err != nil || preStartAttempts != 0 {
		t.Fatalf("mine created an attempt: %d %v", preStartAttempts, err)
	}
	if individual.ID != "" {
		items, _, err := r.ListLearnerAssignments(ctx, studentA, 1, 20)
		if err != nil {
			t.Fatal(err)
		}
		found := false
		for _, item := range items {
			if item.AssignmentID == individual.ID && item.CanStart {
				found = true
			}
		}
		if !found {
			t.Error("target student cannot see new assignment")
		}
		items, _, err = r.ListLearnerAssignments(ctx, studentB, 1, 20)
		if err != nil {
			t.Fatal(err)
		}
		for _, item := range items {
			if item.AssignmentID == individual.ID {
				t.Error("other student sees individual assignment")
			}
		}
		if _, err = r.StartAssigned(ctx, studentB, individual.ID, id(90)); err == nil {
			t.Error("other student can start")
		}
		started, err := r.StartAssigned(ctx, studentA, individual.ID, id(91))
		if err != nil {
			t.Fatalf("target student cannot start: %v", err)
		}
		assertInstructions(individual.ID, "", true)
		if _, err = r.Submit(ctx, studentA, started.ID, id(93)); err != nil {
			t.Fatalf("submit synthetic attempt: %v", err)
		}
		exec(`UPDATE assessment_assignments SET status='closed' WHERE id=$1`, individual.ID)
		assertInstructions(individual.ID, "", true)
		exec(`UPDATE assessment_assignments SET status='active' WHERE id=$1`, individual.ID)
		exec(`UPDATE assessment_assignments SET max_attempts_override=1 WHERE id=$1`, individual.ID)
		assertInstructions(individual.ID, "", true)
		exec(`UPDATE assessment_assignments SET max_attempts_override=NULL WHERE id=$1`, individual.ID)
	}
	exec(`UPDATE teaching_assignments SET status='revoked' WHERE school_id=$1 AND teacher_id=$2 AND class_id=$3 AND subject_id=$4`, school, teacher, classA, subject)
	assign(teacher, identity.RoleTeacher, draft.ID, school, nil, []string{studentA}, 409)
	exec(`UPDATE teaching_assignments SET status='active' WHERE school_id=$1 AND teacher_id=$2 AND class_id=$3 AND subject_id=$4`, school, teacher, classA, subject)
	supDraft := create(supervisor, identity.RoleSupervisor, "SCHOOL-OWNED", false)
	publish(supervisor, identity.RoleSupervisor, supDraft)
	supIndividual := assign(supervisor, identity.RoleSupervisor, supDraft.ID, school, nil, []string{studentA}, 201)
	assign(supervisor, identity.RoleSupervisor, supDraft.ID, school, nil, []string{studentB}, 409)
	assign(supervisor, identity.RoleSupervisor, supDraft.ID, school, nil, []string{inactiveStudent}, 409)
	assign(director, identity.RoleSchoolAdmin, supDraft.ID, school, []string{classB}, nil, 201)
	assign(admin, identity.RoleAdmin, supDraft.ID, other, []string{classC}, nil, 409)
	// Personal teacher assessment distribution retains the ordinary generic
	// path: no special school-draft flag or new school contract path rule.
	personal := create(teacher, identity.RoleTeacher, "PERSONAL", false)
	request(teacher, identity.RoleTeacher, http.MethodPost, "/"+personal.ID+"/workflow", map[string]any{"expectedRevision": personal.Revision, "status": "pending_review"}, 200)
	current, err := r.Get(ctx, personal.ID)
	if err != nil {
		t.Fatal(err)
	}
	request(admin, identity.RoleAdmin, http.MethodPost, "/"+personal.ID+"/workflow", map[string]any{"expectedRevision": current.Revision, "status": "approved"}, 200)
	current, err = r.Get(ctx, personal.ID)
	if err != nil {
		t.Fatal(err)
	}
	request(admin, identity.RoleAdmin, http.MethodPost, "/"+personal.ID+"/publication", map[string]any{"expectedRevision": current.Revision, "published": true}, 200)
	current, err = r.Get(ctx, personal.ID)
	if err != nil {
		t.Fatal(err)
	}
	request(admin, identity.RoleAdmin, http.MethodPost, "/"+personal.ID+"/visibility", map[string]any{"expectedRevision": current.Revision, "isVisible": true}, 200)
	exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, otherPath)
	assign(teacher, identity.RoleTeacher, draft.ID, school, []string{classA}, nil, 409)
	assign(supervisor, identity.RoleSupervisor, supDraft.ID, school, []string{classA}, nil, 409)
	personalAssignment := assign(teacher, identity.RoleTeacher, personal.ID, school, []string{classA}, nil, 201)
	exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, path)
	exec(`UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1 AND module_code='SCHOOL_ASSESSMENTS'`, contract)
	assign(teacher, identity.RoleTeacher, draft.ID, school, []string{classA}, nil, 409)
	assign(supervisor, identity.RoleSupervisor, supDraft.ID, school, []string{classA}, nil, 409)
	var count int
	if err := db.QueryRow(ctx, `SELECT count(*)::int FROM assessment_assignments WHERE assessment_id=$1`, draft.ID).Scan(&count); err != nil || count != 3 {
		t.Errorf("expected exactly initial+individual+class grants, got %d err=%v", count, err)
	}
	if err := db.QueryRow(ctx, `SELECT count(*)::int FROM assessment_assignments WHERE assessment_id=$1`, supDraft.ID).Scan(&count); err != nil || count != 3 {
		t.Errorf("expected exactly initial+supervisor+director grants, got %d err=%v", count, err)
	}

	t.Run("reactivation rechecks pinned scope but preserves close and personal history", func(t *testing.T) {
		exec(`UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1 AND module_code='SCHOOL_ASSESSMENTS'`, contract)
		status := func(actor string, role identity.Role, assignmentID string, target assessment.AssignmentStatus, want int) {
			t.Helper()
			before, e := r.getAssignment(ctx, assignmentID)
			if e != nil {
				t.Fatal(e)
			}
			h := assessmenthttp.NewAssignments(assignments, placementAuthorityHTTPAuth{identity.User{ID: actor, Status: "active", Roles: []identity.Role{role}}})
			raw, _ := json.Marshal(map[string]any{"status": target})
			req := httptest.NewRequest(http.MethodPost, "/"+assignmentID+"/status", strings.NewReader(string(raw)))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != want {
				t.Errorf("%s %s got %d want %d: %s", role, target, rec.Code, want, rec.Body.String())
			}
			row, e := r.getAssignment(ctx, assignmentID)
			if e != nil {
				t.Fatal(e)
			}
			expected := target
			if want != 200 {
				expected = before.Status
			}
			if row.Status != expected {
				t.Errorf("status mutation persisted: got %s want %s", row.Status, expected)
				// Keep RED cases independent; GREEN never needs this reset.
				exec(`UPDATE assessment_assignments SET status=$2 WHERE id=$1`, assignmentID, expected)
			}
		}
		closeAsTeacher := func(id string) { status(teacher, identity.RoleTeacher, id, assessment.AssignmentClosed, 200) }
		activateAsTeacher := func(id string, want int) {
			status(teacher, identity.RoleTeacher, id, assessment.AssignmentActive, want)
		}
		list := func(actor string, role identity.Role, want int) {
			t.Helper()
			rec := request(actor, role, http.MethodGet, "/"+draft.ID+"/assignments?page=1&limit=20", nil, 200)
			var out assessment.AssignmentPage
			if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
				t.Fatal(err)
			}
			if len(out.Items) != want {
				t.Errorf("%s bound assignment list got %d want %d", role, len(out.Items), want)
			}
		}
		list(teacher, identity.RoleTeacher, 3)
		list(otherTeacher, identity.RoleTeacher, 0)
		list(admin, identity.RoleAdmin, 3)
		closeAsTeacher(individual.ID)
		status(supervisor, identity.RoleSupervisor, supIndividual.ID, assessment.AssignmentClosed, 200)
		status(teacher, identity.RoleTeacher, personalAssignment.ID, assessment.AssignmentClosed, 200)
		// The same class remains assigned, but not for this test's subject.
		exec(`UPDATE teaching_assignments SET subject_id=$5 WHERE school_id=$1 AND teacher_id=$2 AND class_id=$3 AND subject_id=$4`, school, teacher, classA, subject, otherSubject)
		list(teacher, identity.RoleTeacher, 0)
		status(teacher, identity.RoleTeacher, classAssignment.ID, assessment.AssignmentClosed, 409)
		status(teacher, identity.RoleTeacher, classAssignment.ID, assessment.AssignmentCancelled, 409)
		list(admin, identity.RoleAdmin, 3)
		status(admin, identity.RoleAdmin, classAssignment.ID, assessment.AssignmentClosed, 200)
		activateAsTeacher(classAssignment.ID, 409)
		activateAsTeacher(individual.ID, 409)
		exec(`UPDATE teaching_assignments SET subject_id=$4 WHERE school_id=$1 AND teacher_id=$2 AND class_id=$3 AND subject_id=$5`, school, teacher, classA, subject, otherSubject)
		exec(`UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2 AND role='student'`, school, studentA)
		activateAsTeacher(individual.ID, 409)
		status(supervisor, identity.RoleSupervisor, supIndividual.ID, assessment.AssignmentActive, 409)
		exec(`UPDATE school_memberships SET status='active' WHERE school_id=$1 AND user_id=$2 AND role='student'`, school, studentA)
		exec(`UPDATE class_memberships SET status='revoked' WHERE class_id=$1 AND user_id=$2`, classA, studentA)
		exec(`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1,$2,'active')`, classB, studentA)
		activateAsTeacher(individual.ID, 409)
		exec(`DELETE FROM class_memberships WHERE class_id=$1 AND user_id=$2`, classB, studentA)
		exec(`UPDATE class_memberships SET status='active' WHERE class_id=$1 AND user_id=$2`, classA, studentA)
		status(admin, identity.RoleAdmin, individual.ID, assessment.AssignmentActive, 409)
		exec(`UPDATE school_supervisor_scopes SET status='revoked' WHERE school_id=$1 AND supervisor_user_id=$2`, school, supervisor)
		status(supervisor, identity.RoleSupervisor, supIndividual.ID, assessment.AssignmentActive, 409)
		exec(`UPDATE school_supervisor_scopes SET status='active' WHERE school_id=$1 AND supervisor_user_id=$2`, school, supervisor)
		exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, otherPath)
		activateAsTeacher(individual.ID, 409)
		status(supervisor, identity.RoleSupervisor, supIndividual.ID, assessment.AssignmentActive, 409)
		// Ordinary personal reactivation keeps the previous route/policy.
		status(teacher, identity.RoleTeacher, personalAssignment.ID, assessment.AssignmentActive, 200)
		// The active contract now permits the *new* version only, not the
		// historical version this closed assignment actually pins.
		exec(`INSERT INTO assessment_versions(assessment_id,version,title,path_id,assessment_kind,normal_mode,access_type,version_status,published_at)
		VALUES($1,2,'New licensed version',$2,'normal','exam','private','published',now())`, supDraft.ID, otherPath)
		exec(`UPDATE assessments SET current_version=2,published_version=2 WHERE id=$1`, supDraft.ID)
		status(supervisor, identity.RoleSupervisor, supIndividual.ID, assessment.AssignmentActive, 409)
		exec(`UPDATE assessments SET current_version=1,published_version=1 WHERE id=$1`, supDraft.ID)
		exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, path)
		// Closing/cancelling a grant is not new licensed delivery. Exact owner
		// with current subject/class may still stop it after contract expiry.
		exec(`UPDATE school_contracts SET valid_until=now()-interval '1 day' WHERE id=$1`, contract)
		list(teacher, identity.RoleTeacher, 3)
		status(teacher, identity.RoleTeacher, individual.ID, assessment.AssignmentCancelled, 200)
		exec(`UPDATE school_contracts SET valid_until=NULL WHERE id=$1`, contract)
		exec(`UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1 AND module_code='SCHOOL_ASSESSMENTS'`, contract)
		list(teacher, identity.RoleTeacher, 3)
		status(teacher, identity.RoleTeacher, classAssignment.ID, assessment.AssignmentClosed, 200)
		activateAsTeacher(individual.ID, 409)
		status(supervisor, identity.RoleSupervisor, supIndividual.ID, assessment.AssignmentActive, 409)
		exec(`UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1 AND module_code='SCHOOL_ASSESSMENTS'`, contract)
		activateAsTeacher(individual.ID, 200)
		activateAsTeacher(classAssignment.ID, 200)
		status(supervisor, identity.RoleSupervisor, supIndividual.ID, assessment.AssignmentActive, 200)
	})

	// Support-group handoff carries the observed class, not a class-wide target.
	// A move into another class that the same teacher teaches must invalidate
	// the stale support-group selection rather than silently assigning there.
	exec(`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status) VALUES ($1,$2,$3,$4,'active')`, school, teacher, classB, subject)
	supportPayload := map[string]any{"schoolId": school, "classIds": []string{}, "userIds": []string{studentA}, "expectedClassId": classA}
	request(teacher, identity.RoleTeacher, http.MethodPost, "/"+draft.ID+"/assignments", supportPayload, 201)
	// Simulate the canonical class mover while it holds the stable student row
	// lock: a concurrent support handoff must wait and then see the new class.
	moveTx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer moveTx.Rollback(ctx)
	if _, err = moveTx.Exec(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, studentA); err != nil {
		t.Fatal(err)
	}
	if _, err = moveTx.Exec(ctx, `UPDATE class_memberships SET status='inactive' WHERE class_id=$1 AND user_id=$2`, classA, studentA); err != nil {
		t.Fatal(err)
	}
	if _, err = moveTx.Exec(ctx, `INSERT INTO class_memberships(class_id,user_id,status) VALUES($1,$2,'active')`, classB, studentA); err != nil {
		t.Fatal(err)
	}
	var countBefore, countAfter int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM assessment_assignments WHERE assessment_id=$1`, draft.ID).Scan(&countBefore); err != nil {
		t.Fatal(err)
	}
	result := make(chan error, 1)
	go func() {
		_, err := r.CreateAssignment(ctx, teacher, []identity.Role{identity.RoleTeacher}, draft.ID, assessment.AssignmentWrite{SchoolID: school, UserIDs: []string{studentA}, ExpectedClassID: classA})
		result <- err
	}()
	deadline := time.After(3 * time.Second)
	for {
		var waiting bool
		if err = db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM users WHERE id=ANY%')`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if waiting {
			break
		}
		select {
		case err := <-result:
			t.Fatalf("assignment did not wait for class move: %v", err)
		case <-deadline:
			t.Fatal("assignment did not reach student lock")
		case <-time.After(10 * time.Millisecond):
		}
	}
	if err = moveTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	select {
	case err = <-result:
		if !errors.Is(err, assessment.ErrConflict) {
			t.Fatalf("stale concurrent support assignment: %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("assignment stuck after move commit")
	}
	request(teacher, identity.RoleTeacher, http.MethodPost, "/"+draft.ID+"/assignments", supportPayload, 409)
	if err = db.QueryRow(ctx, `SELECT count(*) FROM assessment_assignments WHERE assessment_id=$1`, draft.ID).Scan(&countAfter); err != nil || countAfter != countBefore {
		t.Fatalf("stale support attempt inserted rows: %d -> %d (%v)", countBefore, countAfter, err)
	}
	// A regular individual assignment still uses the current teacher scope.
	assign(teacher, identity.RoleTeacher, draft.ID, school, nil, []string{studentA}, 201)
	exec(`DELETE FROM class_memberships WHERE class_id=$1 AND user_id=$2`, classB, studentA)
	exec(`UPDATE class_memberships SET status='active' WHERE class_id=$1 AND user_id=$2`, classA, studentA)
	exec(`DELETE FROM teaching_assignments WHERE school_id=$1 AND teacher_id=$2 AND class_id=$3 AND subject_id=$4`, school, teacher, classB, subject)

}
