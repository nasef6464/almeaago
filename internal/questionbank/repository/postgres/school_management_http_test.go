package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	questionhttp "github.com/nasef6464/almeaago/internal/questionbank/transport/http"
)

func TestSchoolQuestionBankManagementHTTPPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	id := func(n int) string { return fmt.Sprintf("32000000-0000-4000-8000-%012d", n) }
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	school, other, contract, class, path, subject, skill := id(1), id(2), id(3), id(4), id(5), id(6), id(7)
	supervisor, director, teacher, admin := id(11), id(12), id(13), id(14)
	exec(`INSERT INTO schools(id,code,name) VALUES($1,'QA','A'),($2,'QB','B')`, school, other)
	exec(`INSERT INTO classes(id,school_id,code,name) VALUES($1,$2,'A','A')`, class, school)
	exec(`INSERT INTO paths(id,code,name) VALUES($1,'P','Path')`, path)
	exec(`INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'S','Subject')`, subject, path)
	exec(`INSERT INTO skills(id,subject_id,code,name,kind) VALUES($1,$2,'K','Skill','main')`, skill, subject)
	for n, role := range map[int]string{11: "supervisor", 12: "school_admin", 13: "teacher", 14: "admin"} {
		exec(`INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'Fixture','x')`, id(n), fmt.Sprintf("manage%d@example.invalid", n))
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,$2)`, id(n), role)
	}
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$2,'supervisor','active'),($1,$3,'school_admin','active')`, school, supervisor, director)
	exec(`INSERT INTO school_membership_permissions(membership_id,permission) SELECT id,'SCHOOL_ASSESSMENTS_MANAGE' FROM school_memberships WHERE user_id=$1`, director)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1,$2,'class',$3,'active')`, school, supervisor, class)
	exec(`INSERT INTO school_contracts(id,school_id,status) VALUES($1,$2,'active')`, contract, school)
	exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SCHOOL_ASSESSMENTS',true),($1,'QUESTION_BANK',true)`, contract)
	exec(`INSERT INTO content_trainer_path_scopes(user_id,path_id) VALUES($1,$2)`, teacher, path)
	repo := New(db, sectionAudit{})
	svc := questionapp.NewServiceWithAuthorScope(repo, contentapp.NewCombinedAuthorScope(contentpg.New(db, sectionAudit{}), orgpg.New(db, sectionAudit{})))
	call := func(actor string, role identity.Role, method, url string, data any, want int) *httptest.ResponseRecorder {
		t.Helper()
		b, _ := json.Marshal(data)
		handler := questionhttp.New(svc, templateHTTPActor{identity.User{ID: actor, Roles: []identity.Role{role}}})
		req := httptest.NewRequest(method, url, bytes.NewReader(b)).WithContext(ctx)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-CSRF-Token", "template-test")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("%s %s %s got %d want %d: %s", role, method, url, rec.Code, want, rec.Body.String())
		}
		return rec
	}
	correct := 1
	version := questionapp.VersionInput{PathID: path, SubjectID: subject, QuestionType: question.QuestionMCQ, TextContent: "2 + 2 = ?", CorrectOptionIndex: &correct,
		Options: []questionapp.OptionInput{{Text: "3"}, {Text: "4"}}, SkillLinks: []questionapp.SkillLinkInput{{SkillID: skill, RelationType: question.RelationMain}}}
	create := func(actor string, role identity.Role, owner, code string, want int) *httptest.ResponseRecorder {
		return call(actor, role, http.MethodPost, "/", questionapp.CreateInput{QuestionCode: code, OwnerType: question.OwnerSchool, OwnerID: owner, Version: version}, want)
	}
	created := create(supervisor, identity.RoleSupervisor, school, "SCHOOL-Q", 201)
	var response struct{ Question struct{ ID string } }
	if err := json.Unmarshal(created.Body.Bytes(), &response); err != nil || response.Question.ID == "" {
		t.Fatalf("seed question: %v %s", err, created.Body.String())
	}
	qid := response.Question.ID
	list := "/?schoolId=" + school
	verify := func(actor string, role identity.Role, code string, want int) {
		t.Helper()
		call(actor, role, http.MethodGet, list, nil, want)
		call(actor, role, http.MethodGet, "/"+qid+"/staff", nil, want)
		create(actor, role, school, code, func() int {
			if want == 200 {
				return 201
			}
			return want
		}())
	}
	verify(director, identity.RoleSchoolAdmin, "DIRECTOR", 200)
	create(supervisor, identity.RoleSupervisor, other, "CROSS-SCHOOL", 403)
	exec(`UPDATE school_memberships SET status='revoked' WHERE user_id=$1`, supervisor)
	verify(supervisor, identity.RoleSupervisor, "STALE-MEMBERSHIP", 403)
	exec(`UPDATE school_memberships SET status='active' WHERE user_id=$1`, supervisor)
	exec(`UPDATE school_supervisor_scopes SET status='revoked' WHERE supervisor_user_id=$1`, supervisor)
	verify(supervisor, identity.RoleSupervisor, "STALE-DELEGATION", 403)
	exec(`UPDATE school_supervisor_scopes SET status='active' WHERE supervisor_user_id=$1`, supervisor)
	exec(`UPDATE classes SET status='archived' WHERE id=$1`, class)
	verify(supervisor, identity.RoleSupervisor, "ARCHIVED-CLASS", 403)
	exec(`UPDATE classes SET status='active' WHERE id=$1`, class)
	exec(`DELETE FROM user_roles WHERE user_id=$1`, supervisor)
	verify(supervisor, identity.RoleSupervisor, "REMOVED-ROLE", 403)
	exec(`INSERT INTO user_roles(user_id,role) VALUES($1,'supervisor')`, supervisor)
	exec(`UPDATE users SET status='disabled' WHERE id=$1`, supervisor)
	verify(supervisor, identity.RoleSupervisor, "DISABLED-USER", 403)
	exec(`UPDATE users SET status='active' WHERE id=$1`, supervisor)
	exec(`UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1 AND module_code='SCHOOL_ASSESSMENTS'`, contract)
	verify(supervisor, identity.RoleSupervisor, "NO-ASSESSMENT-SUP", 403)
	verify(director, identity.RoleSchoolAdmin, "NO-ASSESSMENT-DIR", 403)
	exec(`UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1 AND module_code='SCHOOL_ASSESSMENTS'`, contract)
	exec(`UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1 AND module_code='QUESTION_BANK'`, contract)
	verify(supervisor, identity.RoleSupervisor, "NO-BANK-SUP", 403)
	verify(director, identity.RoleSchoolAdmin, "NO-BANK-DIR", 403)
	version.TextContent = "Updated text"
	call(supervisor, identity.RoleSupervisor, http.MethodPost, "/"+qid+"/versions", map[string]any{"expectedCurrentVersion": 1, "version": version}, 403)
	create(admin, identity.RoleAdmin, school, "ADMIN-OVERRIDE", 201)
	call(teacher, identity.RoleTeacher, http.MethodPost, "/", questionapp.CreateInput{QuestionCode: "PERSONAL", OwnerType: question.OwnerTeacher, OwnerID: teacher, Version: version}, 201)
	exec(`UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1 AND module_code='QUESTION_BANK'`, contract)
	exec(`UPDATE school_contracts SET valid_until=now()-interval '1 day' WHERE id=$1`, contract)
	verify(supervisor, identity.RoleSupervisor, "EXPIRED", 403)
	exec(`UPDATE school_contracts SET valid_until=NULL WHERE id=$1`, contract)
	exec(`DELETE FROM school_membership_permissions WHERE membership_id IN (SELECT id FROM school_memberships WHERE user_id=$1)`, director)
	verify(director, identity.RoleSchoolAdmin, "NO-PERMISSION", 403)
	verify(supervisor, identity.RoleSupervisor, "RESTORED", 200)
	call(supervisor, identity.RoleSupervisor, http.MethodPost, "/"+qid+"/versions", map[string]any{"expectedCurrentVersion": 1, "version": version}, 200)
	var count int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM questions WHERE owner_type='school' AND owner_id=$1`, school).Scan(&count); err != nil || count != 4 {
		t.Fatalf("denied writes must not be persisted: school question count %d, err %v", count, err)
	}
}
