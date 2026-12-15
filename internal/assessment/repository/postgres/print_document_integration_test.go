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
	doc, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent, nil, assessment.PrintDistribution)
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
	key, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintAnswerKey, nil, assessment.PrintDistribution)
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
		if _, err := repo.PrintDocument(ctx, actor, roles, exam, assessment.PrintAnswerKey, nil, assessment.PrintDistribution); err != nil {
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
			if _, err := repo.PrintDocument(ctx, actor, roles, exam, variant, nil, assessment.PrintDistribution); !errors.Is(err, assessment.ErrNotFound) {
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
	// Version pin (2026-12-15): the student sheet was printed from v1, then
	// v2 was published with a different question version and correct
	// option. An unpinned print follows v2 (current behaviour), while a
	// print pinned to v1 must reproduce the v1 sheet and the v1 key, so
	// the key always matches the paper already handed out.
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO assessment_versions(assessment_id,version,title,max_attempts,path_id,subject_id,assessment_kind,access_type) VALUES($1::uuid,2,'اختبار طباعة محدث',3,$2::uuid,$3::uuid,'normal','private')`, []any{exam, pathID, subjectS}},
		{`UPDATE questions SET current_version=2 WHERE id=$1::uuid`, []any{q1}},
		{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1::uuid,2,'mcq','كم ٣+٣؟',0,'شرح الإصدار الثاني')`, []any{q1}},
		{`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,2,0,'ستة'),($1::uuid,2,1,'سبعة')`, []any{q1}},
		{`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order,points) VALUES($1::uuid,2,$2::uuid,2,0,2)`, []any{exam, q1}},
		{`UPDATE assessment_versions SET version_status='superseded', published_at=now() WHERE assessment_id=$1::uuid AND version=1`, []any{exam}},
		{`UPDATE assessment_versions SET version_status='published', published_at=now() WHERE assessment_id=$1::uuid AND version=2`, []any{exam}},
		{`UPDATE assessments SET current_version=2, published_version=2 WHERE id=$1::uuid`, []any{exam}},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}
	v1, v2, v99, v0, vNeg := 1, 2, 99, 0, -1
	unpinned, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent, nil, assessment.PrintDistribution)
	if err != nil {
		t.Fatal(err)
	}
	if unpinned.Version != 2 || len(unpinned.Questions) != 1 || unpinned.Questions[0].Text != "كم ٣+٣؟" {
		t.Fatalf("unpinned doc after republish = %+v, want v2", unpinned)
	}
	pinnedSheet, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent, &v1, assessment.PrintDistribution)
	if err != nil {
		t.Fatal(err)
	}
	if pinnedSheet.Version != 1 || len(pinnedSheet.Questions) != 2 || pinnedSheet.Questions[0].Text != "كم ٢+٢؟" {
		t.Fatalf("pinned v1 sheet = %+v, want the original v1 sheet", pinnedSheet)
	}
	rawPinned, _ := json.Marshal(pinnedSheet)
	for _, leak := range []string{"correctOptionIndex", "explanation", "لأن الجمع", "نموذج إجابة"} {
		if strings.Contains(string(rawPinned), leak) {
			t.Fatalf("pinned v1 student payload leaks %q: %s", leak, rawPinned)
		}
	}
	var v1KeyAuditsBefore int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM audit_logs
		WHERE action='assessment.answer_key_printed' AND resource_id=$1
		  AND actor_user_id=$2::uuid AND metadata->>'version'='1'`, exam, supA).Scan(&v1KeyAuditsBefore); err != nil {
		t.Fatal(err)
	}
	pinnedKey, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintAnswerKey, &v1, assessment.PrintDistribution)
	if err != nil {
		t.Fatal(err)
	}
	if pinnedKey.Version != 1 || len(pinnedKey.Questions) != 2 ||
		pinnedKey.Questions[0].CorrectOptionIndex == nil || *pinnedKey.Questions[0].CorrectOptionIndex != 1 ||
		pinnedKey.Questions[0].Explanation != "لأن الجمع" {
		t.Fatalf("pinned v1 key = %+v, want v1 answers matching the v1 sheet", pinnedKey)
	}
	var v1KeyAuditsAfter int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM audit_logs
		WHERE action='assessment.answer_key_printed' AND resource_id=$1
		  AND actor_user_id=$2::uuid AND metadata->>'version'='1'`, exam, supA).Scan(&v1KeyAuditsAfter); err != nil {
		t.Fatal(err)
	}
	if v1KeyAuditsAfter != v1KeyAuditsBefore+1 {
		t.Fatalf("pinned v1 key audit rows %d -> %d, want exactly one new row naming version 1", v1KeyAuditsBefore, v1KeyAuditsAfter)
	}
	keyV2, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintAnswerKey, &v2, assessment.PrintDistribution)
	if err != nil {
		t.Fatal(err)
	}
	if keyV2.Version != 2 || len(keyV2.Questions) != 1 ||
		keyV2.Questions[0].CorrectOptionIndex == nil || *keyV2.Questions[0].CorrectOptionIndex != 0 {
		t.Fatalf("pinned v2 key = %+v, want v2 answers", keyV2)
	}
	// Pinning an old version grants nothing outside the caller's scope:
	// out-of-scope staff, student and parent still get ErrNotFound, and a
	// nonexistent version is hidden the same way in and out of scope.
	for actor, roles := range map[string][]identity.Role{
		supB:      {identity.RoleSupervisor},
		directorB: {identity.RoleSchoolAdmin},
		student1:  {identity.RoleStudent},
		parent1:   {identity.RoleParent},
	} {
		for _, variant := range []assessment.PrintVariant{assessment.PrintStudent, assessment.PrintAnswerKey} {
			if _, err := repo.PrintDocument(ctx, actor, roles, exam, variant, &v1, assessment.PrintDistribution); !errors.Is(err, assessment.ErrNotFound) {
				t.Fatalf("pinned v1 actor %s variant %s err = %v, want ErrNotFound", actor, variant, err)
			}
		}
	}
	for _, actorRoles := range []struct {
		actor string
		roles []identity.Role
	}{
		{supA, []identity.Role{identity.RoleSupervisor}},
		{supB, []identity.Role{identity.RoleSupervisor}},
	} {
		if _, err := repo.PrintDocument(ctx, actorRoles.actor, actorRoles.roles, exam, assessment.PrintAnswerKey, &v99, assessment.PrintDistribution); !errors.Is(err, assessment.ErrNotFound) {
			t.Fatalf("pinned v99 actor %s err = %v, want ErrNotFound", actorRoles.actor, err)
		}
	}
	for _, bad := range []*int{&v0, &vNeg} {
		if _, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent, bad, assessment.PrintDistribution); !errors.Is(err, assessment.ErrInvalidInput) {
			t.Fatalf("pinned version %d err = %v, want ErrInvalidInput", *bad, err)
		}
	}

	// Published-only distribution (owner decision 2026-12-15): v3 is a
	// newer draft while v2 stays published. Distribution refuses the
	// draft pinned or unpinned-fallback; staff preview serves it labelled
	// draft, and the student preview still carries no key material.
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO assessment_versions(assessment_id,version,title,max_attempts,path_id,subject_id,assessment_kind,access_type,version_status) VALUES($1::uuid,3,'اختبار طباعة مسودة',3,$2::uuid,$3::uuid,'normal','private','draft')`, []any{exam, pathID, subjectS}},
		{`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order,points) VALUES($1::uuid,3,$2::uuid,2,0,2)`, []any{exam, q1}},
		{`UPDATE assessments SET current_version=3 WHERE id=$1::uuid`, []any{exam}},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}
	v3 := 3
	for _, variant := range []assessment.PrintVariant{assessment.PrintStudent, assessment.PrintAnswerKey} {
		if _, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, variant, &v3, assessment.PrintDistribution); !errors.Is(err, assessment.ErrPrintNotPublished) {
			t.Fatalf("distribution pinned draft v3 variant %s err = %v, want ErrPrintNotPublished", variant, err)
		}
	}
	unpinnedDist, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent, nil, assessment.PrintDistribution)
	if err != nil {
		t.Fatal(err)
	}
	if unpinnedDist.Version != 2 || unpinnedDist.IsDraft || unpinnedDist.Mode != assessment.PrintDistribution {
		t.Fatalf("unpinned distribution = v%d draft=%v mode=%s, want published v2", unpinnedDist.Version, unpinnedDist.IsDraft, unpinnedDist.Mode)
	}
	previewSheet, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent, &v3, assessment.PrintPreview)
	if err != nil {
		t.Fatal(err)
	}
	if previewSheet.Version != 3 || !previewSheet.IsDraft || previewSheet.Mode != assessment.PrintPreview {
		t.Fatalf("preview draft sheet = v%d draft=%v mode=%s, want labelled draft v3", previewSheet.Version, previewSheet.IsDraft, previewSheet.Mode)
	}
	rawPreview, _ := json.Marshal(previewSheet)
	for _, leak := range []string{"correctOptionIndex", "explanation", "شرح الإصدار الثاني"} {
		if strings.Contains(string(rawPreview), leak) {
			t.Fatalf("draft preview student payload leaks %q: %s", leak, rawPreview)
		}
	}
	previewKey, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintAnswerKey, &v3, assessment.PrintPreview)
	if err != nil {
		t.Fatal(err)
	}
	if !previewKey.IsDraft || previewKey.Questions[0].CorrectOptionIndex == nil {
		t.Fatalf("preview draft key = %+v, want labelled draft key for staff", previewKey)
	}
	var draftKeyAudits int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM audit_logs
		WHERE action='assessment.answer_key_printed' AND resource_id=$1
		  AND metadata->>'version'='3' AND metadata->>'mode'='preview' AND metadata->>'draft'='true'`, exam).Scan(&draftKeyAudits); err != nil || draftKeyAudits != 1 {
		t.Fatalf("draft preview key audit rows = %d err=%v, want 1", draftKeyAudits, err)
	}
	// Preview grants nothing outside scope, and never to student/parent.
	for actor, roles := range map[string][]identity.Role{
		supB: {identity.RoleSupervisor}, student1: {identity.RoleStudent}, parent1: {identity.RoleParent},
	} {
		if _, err := repo.PrintDocument(ctx, actor, roles, exam, assessment.PrintStudent, &v3, assessment.PrintPreview); !errors.Is(err, assessment.ErrNotFound) {
			t.Fatalf("preview draft actor %s err = %v, want ErrNotFound", actor, err)
		}
	}
	// Never-published assessment: distribution has nothing to distribute,
	// staff preview still works labelled draft.
	const examDraft = "32000000-0000-4000-8000-000000000042"
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO assessments(id,assessment_code,owner_type,owner_school_id,created_by,workflow_status,current_version,published_version,is_published,is_visible) VALUES($1::uuid,'PRINT-DRAFT','school',$2::uuid,$3::uuid,'draft',1,NULL,false,false)`, []any{examDraft, schoolA, supA}},
		{`INSERT INTO assessment_versions(assessment_id,version,title,max_attempts,path_id,subject_id,assessment_kind,access_type,version_status) VALUES($1::uuid,1,'مسودة لم تنشر',3,$2::uuid,$3::uuid,'normal','private','draft')`, []any{examDraft, pathID, subjectS}},
		{`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order,points) VALUES($1::uuid,1,$2::uuid,1,0,2)`, []any{examDraft, q1}},
	} {
		if _, err := db.Exec(ctx, stmt.sql, stmt.args...); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, examDraft, assessment.PrintStudent, nil, assessment.PrintDistribution); !errors.Is(err, assessment.ErrPrintNotPublished) {
		t.Fatalf("never-published distribution err = %v, want ErrPrintNotPublished", err)
	}
	neverPreview, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, examDraft, assessment.PrintStudent, nil, assessment.PrintPreview)
	if err != nil {
		t.Fatal(err)
	}
	if neverPreview.Version != 1 || !neverPreview.IsDraft {
		t.Fatalf("never-published preview = v%d draft=%v, want labelled draft v1", neverPreview.Version, neverPreview.IsDraft)
	}
	if _, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent, nil, assessment.PrintMode("bogus")); !errors.Is(err, assessment.ErrInvalidInput) {
		t.Fatalf("bogus mode err = %v, want ErrInvalidInput", err)
	}

	// Restore v1 as published/current for the scenarios below.
	if _, err := db.Exec(ctx, `UPDATE assessments SET current_version=1, published_version=1 WHERE id=$1::uuid`, exam); err != nil {
		t.Fatal(err)
	}
	// A cancelled assignment no longer grants print access to the teacher
	// whose only path was that assignment.
	if _, err := db.Exec(ctx, `UPDATE assessment_assignments SET status='cancelled' WHERE id=$1::uuid`, assignA); err != nil {
		t.Fatal(err)
	}
	for _, variant := range []assessment.PrintVariant{assessment.PrintStudent, assessment.PrintAnswerKey} {
		if _, err := repo.PrintDocument(ctx, teacherA, []identity.Role{identity.RoleTeacher}, exam, variant, nil, assessment.PrintDistribution); !errors.Is(err, assessment.ErrNotFound) {
			t.Fatalf("cancelled assignment variant %s err = %v, want ErrNotFound", variant, err)
		}
	}
	// A suspended owning school blocks its director's answer key.
	if _, err := db.Exec(ctx, `UPDATE schools SET status='suspended' WHERE id=$1::uuid`, schoolA); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.PrintDocument(ctx, directorA, []identity.Role{identity.RoleSchoolAdmin}, exam, assessment.PrintAnswerKey, nil, assessment.PrintDistribution); !errors.Is(err, assessment.ErrNotFound) {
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
	if doc, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintAnswerKey, nil, assessment.PrintDistribution); err == nil || len(doc.Questions) != 0 {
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
	if _, err := repo.PrintDocument(ctx, supA, []identity.Role{identity.RoleSupervisor}, exam, assessment.PrintStudent, nil, assessment.PrintDistribution); !errors.Is(err, assessment.ErrPrintTooLarge) {
		t.Fatalf("201-question print err = %v, want ErrPrintTooLarge", err)
	}
}
