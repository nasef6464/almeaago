package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sort"
	"strings"
	"testing"
	"time"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	questionhttp "github.com/nasef6464/almeaago/internal/questionbank/transport/http"
)

func TestSchoolAssessmentPickerHTTPPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	id := func(n int) string { return fmt.Sprintf("31000000-0000-4000-8000-%012d", n) }
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	school, otherSchool, path, subj, otherSubj := id(1), id(2), id(3), id(4), id(5)
	teacher, supervisor, director, stale, student := id(6), id(7), id(8), id(9), id(10)
	class, otherClass, contract, otherContract := id(11), id(12), id(13), id(14)
	bank, trainingBank, archivedBank, wrongBank := id(15), id(16), id(17), id(18)
	exec(`INSERT INTO schools(id,code,name) VALUES($1,'A','A'),($2,'B','B')`, school, otherSchool)
	exec(`INSERT INTO paths(id,code,name) VALUES($1,'PICK-P','Path')`, path)
	exec(`INSERT INTO subjects(id,path_id,code,name) VALUES($1,$3,'PICK-S','Subject'),($2,$3,'PICK-O','Other')`, subj, otherSubj, path)
	exec(`INSERT INTO classes(id,school_id,code,name) VALUES($1,$3,'A','A'),($2,$4,'B','B')`, class, otherClass, school, otherSchool)
	for n, role := range map[int]string{6: "teacher", 7: "supervisor", 8: "school_admin", 9: "supervisor", 10: "student"} {
		exec(`INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'Fixture','x')`, id(n), fmt.Sprintf("picker%d@example.invalid", n))
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,$2)`, id(n), role)
	}
	exec(`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES
	  ($1,$3,'teacher','active'),($2,$3,'teacher','active'),($1,$4,'supervisor','active'),
	  ($1,$5,'school_admin','active'),($1,$6,'supervisor','revoked')`, school, otherSchool, teacher, supervisor, director, stale)
	exec(`INSERT INTO school_membership_permissions(membership_id,permission)
	SELECT id,'SCHOOL_ASSESSMENTS_MANAGE' FROM school_memberships WHERE user_id=$1 AND school_id=$2`, director, school)
	exec(`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status)
	VALUES($1,$2,'class',$4,'active'),($1,$3,'class',$4,'active')`, school, supervisor, stale, class)
	exec(`INSERT INTO school_contracts(id,school_id,status,metadata) VALUES
	($1,$3,'active',jsonb_build_object('allowedPaths',jsonb_build_array($5::text))),($2,$4,'active','{}'::jsonb)`, contract, otherContract, school, otherSchool, path)
	exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES
	($1,'SCHOOL_ASSESSMENTS',true),($1,'QUESTION_BANK',true),($2,'SCHOOL_ASSESSMENTS',true),($2,'QUESTION_BANK',true)`, contract, otherContract)
	exec(`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status)
	VALUES($1,$3,$4,$6,'active'),($2,$3,$5,$6,'active')`, school, otherSchool, teacher, class, otherClass, subj)
	exec(`INSERT INTO question_collections(id,path_id,subject_id,name,color,show_exams,show_practice,show_mocks,is_archived)
	VALUES($1,$5,$6,'الأكثر تكرارًا','red',true,false,true,false),
	($2,$5,$6,'تدريب فقط','blue',false,true,false,false),
	($3,$5,$6,'مؤرشف','green',true,true,true,true),
	($4,$5,$7,'مادة أخرى','gray',true,true,true,false)`, bank, trainingBank, archivedBank, wrongBank, path, subj, otherSubj)
	// Seed real taxonomy + versions in one transaction (version FK is deferred).
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	qset := []struct {
		n                                     int
		code, owner, ownerID, status, subject string
	}{
		{21, "PLATFORM", "platform", "", "approved", subj}, {22, "OWN-SCHOOL", "school", school, "approved", subj},
		{23, "OTHER-SCHOOL", "school", otherSchool, "approved", subj}, {24, "OWN-TEACHER", "teacher", teacher, "approved", subj},
		{25, "DRAFT", "school", school, "draft", subj}, {26, "OTHER-SUBJECT", "platform", "", "approved", otherSubj},
	}
	for _, q := range qset {
		if _, err := tx.Exec(ctx, `INSERT INTO questions(id,path_id,subject_id,question_code,owner_type,owner_id,workflow_status)
		VALUES($1,$2,$3,$4,$5,NULLIF($6,'')::uuid,$7)`, id(q.n), path, q.subject, q.code, q.owner, q.ownerID, q.status); err != nil {
			t.Fatal(err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,explanation)
		VALUES($1,1,'mcq','Fixture question','secret-needle')`, id(q.n)); err != nil {
			t.Fatal(err)
		}
		banks := []string{bank, trainingBank, archivedBank}
		if q.subject == otherSubj {
			banks = []string{wrongBank}
		}
		for _, b := range banks {
			if _, err := tx.Exec(ctx, `INSERT INTO question_collection_members(collection_id,question_id,path_id,subject_id) VALUES($1,$2,$3,$4)`, b, id(q.n), path, q.subject); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	repo := New(db, sectionAudit{})
	svc := questionapp.NewServiceWithAuthorScope(repo, contentapp.NewCombinedAuthorScope(nil, orgpg.New(db, sectionAudit{})))
	request := func(actor string, role identity.Role, q string, want int, wantCodes ...string) {
		t.Helper()
		handler := questionhttp.New(svc, templateHTTPActor{identity.User{ID: actor, Roles: []identity.Role{role}}})
		req := httptest.NewRequest(http.MethodGet, q, nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("%s %s: %d want %d: %s", role, q, rec.Code, want, rec.Body.String())
			return
		}
		if want != 200 {
			return
		}
		var body struct {
			Items []struct {
				Code string `json:"questionCode"`
			}
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		got := []string{}
		for _, item := range body.Items {
			got = append(got, item.Code)
		}
		sort.Strings(got)
		sort.Strings(wantCodes)
		if strings.Join(got, ",") != strings.Join(wantCodes, ",") {
			t.Errorf("picker codes %v want %v", got, wantCodes)
		}
		if strings.Contains(rec.Body.String(), "secret-needle") || strings.Contains(rec.Body.String(), "correctOptionIndex") {
			t.Error("picker leaked solution")
		}
	}
	skillA, skillB := id(30), id(31)
	exec(`INSERT INTO skills(id,subject_id,code,name,kind) VALUES($1,$3,'SK1','Skill 1','main'),($2,$3,'SK2','Skill 2','main')`, skillA, skillB, subj)
	exec(`INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES($1,$3,'main'),($2,$4,'main')`, id(21), id(22), skillA, skillB)
	base := "/?picker=true&schoolId=" + school + "&pathId=" + path + "&subjectId=" + subj + "&collectionId=" + bank
	request(teacher, identity.RoleTeacher, base, 200, "PLATFORM", "OWN-SCHOOL", "OWN-TEACHER")
	request(supervisor, identity.RoleSupervisor, base+"&workflowStatus=draft", 200, "PLATFORM", "OWN-SCHOOL")
	request(director, identity.RoleSchoolAdmin, base, 200, "PLATFORM", "OWN-SCHOOL")
	request(director, identity.RoleSchoolAdmin, base+"&skillId="+skillA, 200, "PLATFORM")
	request(director, identity.RoleSchoolAdmin, base+"&skillId="+skillA+"&skillId="+skillB+"&surface=mocks", 200, "PLATFORM", "OWN-SCHOOL")
	request(director, identity.RoleSchoolAdmin, strings.Replace(base, bank, trainingBank, 1)+"&surface=training", 200, "PLATFORM", "OWN-SCHOOL")
	request(director, identity.RoleSchoolAdmin, strings.Replace(base, school, otherSchool, 1), 403)
	request(teacher, identity.RoleTeacher, base+"&skillId="+skillA, 200, "PLATFORM")
	request(teacher, identity.RoleTeacher, base+"&skillId="+skillA+"&skillId="+skillB, 200, "PLATFORM", "OWN-SCHOOL")
	personal := strings.Replace(base, "&schoolId="+school, "", 1)
	request(teacher, identity.RoleTeacher, personal, 200, "PLATFORM", "OWN-SCHOOL", "OTHER-SCHOOL", "OWN-TEACHER")
	request(teacher, identity.RoleTeacher, strings.Replace(base, "&collectionId="+bank, "", 1), 200, "PLATFORM", "OWN-SCHOOL", "OWN-TEACHER")
	request(supervisor, identity.RoleSupervisor, strings.Replace(base, "&collectionId="+bank, "", 1), 200, "PLATFORM", "OWN-SCHOOL")
	request(teacher, identity.RoleTeacher, strings.Replace(base, subj, otherSubj, 1), 403)
	request(teacher, identity.RoleTeacher, base+"&surface=invalid", 400)

	request(stale, identity.RoleSupervisor, base, 403)
	request(student, identity.RoleStudent, base, 403)
	request(teacher, identity.RoleTeacher, base+"&search=secret-needle", 200)
	request(supervisor, identity.RoleSupervisor, base+"&search=secret-needle", 200)
	request(teacher, identity.RoleTeacher, strings.Replace(base, bank, trainingBank, 1), 200)
	request(teacher, identity.RoleTeacher, strings.Replace(base, bank, trainingBank, 1)+"&surface=training", 200, "PLATFORM", "OWN-SCHOOL", "OWN-TEACHER")
	request(teacher, identity.RoleTeacher, strings.Replace(base, bank, archivedBank, 1), 200)
	request(teacher, identity.RoleTeacher, strings.Replace(base, bank, wrongBank, 1), 200)
	request(teacher, identity.RoleTeacher, base+"&includeOptions=true", 403)
	request(teacher, identity.RoleTeacher, strings.Replace(base, school, otherSchool, 1), 200, "PLATFORM", "OTHER-SCHOOL", "OWN-TEACHER")
	request(teacher, identity.RoleTeacher, "/collections?pathId="+path+"&subjectId="+subj, 403)
	exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, id(999))
	request(teacher, identity.RoleTeacher, base, 403)
	request(supervisor, identity.RoleSupervisor, base, 403)
	exec(`UPDATE school_contracts SET metadata=jsonb_build_object('allowedPaths',jsonb_build_array($2::text)) WHERE id=$1`, contract, path)
	exec(`UPDATE paths SET presentation=jsonb_build_object('isVisible',false) WHERE id=$1`, path)
	request(teacher, identity.RoleTeacher, base, 403)
	request(teacher, identity.RoleTeacher, personal, 200)
	exec(`UPDATE paths SET presentation='{}'::jsonb WHERE id=$1`, path)
	exec(`UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1 AND module_code='QUESTION_BANK'`, contract)
	request(teacher, identity.RoleTeacher, base, 403)
	request(supervisor, identity.RoleSupervisor, base, 403)
	request(director, identity.RoleSchoolAdmin, base, 403)
	exec(`UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1 AND module_code='QUESTION_BANK'`, contract)
	exec(`UPDATE school_memberships SET status='revoked' WHERE school_id=$1 AND user_id=$2`, school, teacher)
	request(teacher, identity.RoleTeacher, base, 403)
}
