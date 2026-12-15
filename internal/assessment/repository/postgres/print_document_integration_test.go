package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// Print slice (2026-12-14): student copy carries no answer or explanation in
// the payload at all; the separate key reaches only in-scope staff.
func TestPrintDocumentPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies public migrations")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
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
	for _, table := range []string{
		"schools", "classes", "class_memberships", "users", "user_roles",
		"school_memberships", "school_membership_permissions",
		"school_contracts", "school_contract_modules", "school_supervisor_scopes",
		"teaching_assignments", "assessments", "assessment_versions",
		"assessment_sections", "assessment_version_questions", "paths",
		"subjects", "assessment_assignments", "assessment_assignment_users",
		"assessment_assignment_classes", "questions", "question_versions",
		"question_options", "assets", "audit_logs",
	} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatal(err)
		}
	}
	const (
		schoolA    = "32000000-0000-4000-8000-000000000001"
		schoolB    = "32000000-0000-4000-8000-000000000002"
		classA     = "32000000-0000-4000-8000-000000000011"
		classB     = "32000000-0000-4000-8000-000000000012"
		supA       = "32000000-0000-4000-8000-000000000021"
		supB       = "32000000-0000-4000-8000-000000000022"
		directorA  = "32000000-0000-4000-8000-000000000023"
		directorB  = "32000000-0000-4000-8000-000000000024"
		teacherA   = "32000000-0000-4000-8000-000000000025"
		teacherOff = "32000000-0000-4000-8000-000000000026"
		student1   = "32000000-0000-4000-8000-000000000027"
		parent1    = "32000000-0000-4000-8000-000000000028"
		exam       = "32000000-0000-4000-8000-000000000041"
		assignA    = "32000000-0000-4000-8000-000000000051"
		pathID     = "32000000-0000-4000-8000-000000000061"
		subjectS   = "32000000-0000-4000-8000-000000000062"
		memberA    = "32000000-0000-4000-8000-000000000071"
		memberB    = "32000000-0000-4000-8000-000000000072"
		contractA  = "32000000-0000-4000-8000-000000000073"
		contractB  = "32000000-0000-4000-8000-000000000074"
		q1         = "32000000-0000-4000-8000-000000000081"
		q2         = "32000000-0000-4000-8000-000000000082"
	)
	stmts := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,'PA','مدرسة أ','active'),($2::uuid,'PB','مدرسة ب','active')`, []any{schoolA, schoolB}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$3::uuid,'CA','فصل أ','active'),($2::uuid,$3::uuid,'CB','فصل ب','active')`, []any{classA, classB, schoolA}},
		{`INSERT INTO users(id,email,password_hash,name,status) SELECT ('32000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'u'||n||'@example.invalid','x','U'||n,'active' FROM generate_series(21,28) n`, nil},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{classA, student1}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active')`, []any{schoolA, student1}},
		{`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1::uuid,$2::uuid,'class',$3::uuid,'active'),($1::uuid,$4::uuid,'class',$5::uuid,'active')`, []any{schoolA, supA, classA, supB, classB}},
		{`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1::uuid,$3::uuid,$5::uuid,'school_admin','active'),($2::uuid,$4::uuid,$6::uuid,'school_admin','active')`, []any{memberA, memberB, schoolA, schoolB, directorA, directorB}},
		{`INSERT INTO school_membership_permissions(membership_id,permission) VALUES($1::uuid,'SCHOOL_ASSESSMENTS_MANAGE'),($2::uuid,'SCHOOL_ASSESSMENTS_MANAGE')`, []any{memberA, memberB}},
		{`INSERT INTO school_contracts(id,school_id,status) VALUES($1::uuid,$3::uuid,'active'),($2::uuid,$4::uuid,'active')`, []any{contractA, contractB, schoolA, schoolB}},
		{`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1::uuid,'SCHOOL_ASSESSMENTS',true),($2::uuid,'SCHOOL_ASSESSMENTS',true)`, []any{contractA, contractB}},
		{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,'PP','P','active')`, []any{pathID}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,'PS','رياضيات','active')`, []any{subjectS, pathID}},
		{`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,'active')`, []any{schoolA, teacherA, classA, subjectS}},
		{`INSERT INTO assessments(id,assessment_code,owner_type,owner_school_id,created_by,workflow_status,current_version,published_version,is_published,is_visible) VALUES($1::uuid,'PRINT-1','school',$2::uuid,$3::uuid,'approved',1,1,true,true)`, []any{exam, schoolA, supA}},
		{`INSERT INTO assessment_versions(assessment_id,version,title,max_attempts,path_id,subject_id,assessment_kind,access_type) VALUES($1::uuid,1,'اختبار طباعة',3,$2::uuid,$3::uuid,'normal','private')`, []any{exam, pathID, subjectS}},
		{`INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,status,created_by) VALUES($1::uuid,$2::uuid,1,$3::uuid,'active',$4::uuid)`, []any{assignA, exam, schoolA, supA}},
		{`INSERT INTO assessment_assignment_classes(assignment_id,class_id) VALUES($1::uuid,$2::uuid)`, []any{assignA, classA}},
		{`INSERT INTO questions(id,question_code,path_id,subject_id,owner_type,created_by,workflow_status,current_version) VALUES($1::uuid,'PQ1',$3::uuid,$4::uuid,'school',$5::uuid,'approved',1),($2::uuid,'PQ2',$3::uuid,$4::uuid,'school',$5::uuid,'approved',1)`, []any{q1, q2, pathID, subjectS, supA}},
		{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1::uuid,1,'mcq','كم ٢+٢؟',1,'لأن الجمع'),($2::uuid,1,'essay','اشرح خطوات الحل',NULL,'نموذج إجابة')`, []any{q1, q2}},
		{`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'ثلاثة'),($1::uuid,1,1,'أربعة')`, []any{q1}},
		{`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order,points) VALUES($1::uuid,1,$2::uuid,1,0,2),($1::uuid,1,$3::uuid,1,1,3)`, []any{exam, q1, q2}},
	}
	for _, s := range stmts {
		if _, err := db.Exec(ctx, s.sql, s.args...); err != nil {
			t.Fatal(err)
		}
	}
	repo := New(db, operationspg.NewAuditWriter())

	// In-scope supervisor: student copy has questions/options, no key material.
	doc, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent)
	if err != nil {
		t.Fatal(err)
	}
	if len(doc.Questions) != 2 || len(doc.Questions[0].Options) != 2 || doc.SchoolName != "مدرسة أ" {
		t.Fatalf("student doc = %+v", doc)
	}
	raw, _ := json.Marshal(doc)
	for _, leak := range []string{"correctOptionIndex", "explanation", "لأن الجمع", "نموذج إجابة"} {
		if strings.Contains(string(raw), leak) {
			t.Fatalf("student payload leaks %q: %s", leak, raw)
		}
	}
	// Key variant carries the answer and explanation for the same supervisor.
	key, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintAnswerKey)
	if err != nil {
		t.Fatal(err)
	}
	if key.Questions[0].CorrectOptionIndex == nil || *key.Questions[0].CorrectOptionIndex != 1 || key.Questions[0].Explanation == "" {
		t.Fatalf("key doc = %+v", key.Questions[0])
	}
	// Director of owning school and assigned teacher may print the key.
	for actor, roles := range map[string][]identity.Role{
		directorA: {identity.RoleSchoolAdmin},
		teacherA:  {identity.RoleTeacher},
	} {
		if _, err := repo.PrintDocument(ctx, actor, roles, exam, assessment.PrintAnswerKey); err != nil {
			t.Fatalf("actor %s key: %v", actor, err)
		}
	}
	// Out-of-scope supervisor, other school director, unassigned teacher,
	// student and parent get ErrNotFound for both variants.
	for actor, roles := range map[string][]identity.Role{
		supB:       {identity.RoleSupervisor},
		directorB:  {identity.RoleSchoolAdmin},
		teacherOff: {identity.RoleTeacher},
		student1:   {identity.RoleStudent},
		parent1:    {identity.RoleParent},
	} {
		for _, variant := range []assessment.PrintVariant{assessment.PrintStudent, assessment.PrintAnswerKey} {
			if _, err := repo.PrintDocument(ctx, actor, roles, exam, variant); !errors.Is(err, assessment.ErrNotFound) {
				t.Fatalf("actor %s variant %s err = %v, want ErrNotFound", actor, variant, err)
			}
		}
	}
	// Instinct defensive review 2026-12-14: every answer-key access leaves
	// an audit row naming the actor, without answer material.
	var keyAudits int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM audit_logs
		WHERE action='assessment.answer_key_printed' AND resource_id=$1
		  AND actor_user_id=$2::uuid AND metadata::text NOT LIKE '%لأن الجمع%'`, exam, supA).Scan(&keyAudits); err != nil || keyAudits < 1 {
		t.Fatalf("answer-key audit rows = %d err=%v", keyAudits, err)
	}
	// A cancelled assignment no longer grants print access to the teacher
	// whose only path was that assignment.
	if _, err := db.Exec(ctx, `UPDATE assessment_assignments SET status='cancelled' WHERE id=$1::uuid`, assignA); err != nil {
		t.Fatal(err)
	}
	for _, variant := range []assessment.PrintVariant{assessment.PrintStudent, assessment.PrintAnswerKey} {
		if _, err := repo.PrintDocument(ctx, teacherA, []identity.Role{identity.RoleTeacher}, exam, variant); !errors.Is(err, assessment.ErrNotFound) {
			t.Fatalf("cancelled assignment variant %s err = %v, want ErrNotFound", variant, err)
		}
	}
	// A suspended owning school blocks its director's answer key.
	if _, err := db.Exec(ctx, `UPDATE schools SET status='suspended' WHERE id=$1::uuid`, schoolA); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.PrintDocument(ctx, directorA, []identity.Role{identity.RoleSchoolAdmin}, exam, assessment.PrintAnswerKey); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("suspended school director key err = %v, want ErrNotFound", err)
	}
	// Fail closed: when the audit insert fails, no answer key is returned.
	if _, err := db.Exec(ctx, `UPDATE schools SET status='active' WHERE id=$1::uuid`, schoolA); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `CREATE FUNCTION pg_temp.fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `CREATE TRIGGER fail_audit_insert BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION pg_temp.fail_audit()`); err != nil {
		t.Fatal(err)
	}
	if doc, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintAnswerKey); err == nil || len(doc.Questions) != 0 {
		t.Fatalf("answer key without audit: doc=%+v err=%v, want refusal", doc, err)
	}
	// Over the 200-question print limit the copy is refused, not truncated.
	for _, sql := range []string{
		`INSERT INTO questions(id,question_code,path_id,subject_id,owner_type,created_by,workflow_status,current_version)
		 SELECT ('32000000-0000-4000-8000-'||lpad((1000+n)::text,12,'0'))::uuid,'PQL'||n,$1::uuid,$2::uuid,'school',$3::uuid,'approved',1 FROM generate_series(1,199) n`,
		`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation)
		 SELECT ('32000000-0000-4000-8000-'||lpad((1000+n)::text,12,'0'))::uuid,1,'mcq','سؤال حد '||n,0,'' FROM generate_series(1,199) n`,
		`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order,points)
		 SELECT $1::uuid,1,('32000000-0000-4000-8000-'||lpad((1000+n)::text,12,'0'))::uuid,1,n+1,1 FROM generate_series(1,199) n`,
	} {
		var args []any
		switch {
		case strings.Contains(sql, "INSERT INTO questions("):
			args = []any{pathID, subjectS, supA}
		case strings.Contains(sql, "assessment_version_questions"):
			args = []any{exam}
		}
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent); !errors.Is(err, assessment.ErrPrintTooLarge) {
		t.Fatalf("201-question print err = %v, want ErrPrintTooLarge", err)
	}
}
