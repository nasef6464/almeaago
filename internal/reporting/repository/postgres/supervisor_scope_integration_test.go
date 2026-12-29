package postgres

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reportingapp "github.com/nasef6464/almeaago/internal/reporting/application"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func TestSupervisorClassScopeReportingPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())

	const (
		schoolA       = "61000000-0000-4000-8000-000000000101"
		schoolB       = "61000000-0000-4000-8000-000000000102"
		classA1       = "61000000-0000-4000-8000-000000000201"
		classA2       = "61000000-0000-4000-8000-000000000202"
		classA3       = "61000000-0000-4000-8000-000000000203"
		classArchived = "61000000-0000-4000-8000-000000000204"
		classB1       = "61000000-0000-4000-8000-000000000205"

		studentA1        = "61000000-0000-4000-8000-000000000301"
		studentA2        = "61000000-0000-4000-8000-000000000302"
		studentA3        = "61000000-0000-4000-8000-000000000303"
		studentSuspended = "61000000-0000-4000-8000-000000000304"
		studentArchived  = "61000000-0000-4000-8000-000000000305"
		studentB1        = "61000000-0000-4000-8000-000000000306"

		teacherID          = "61000000-0000-4000-8000-000000000401"
		supClassMultiID    = "61000000-0000-4000-8000-000000000501"
		supSchoolWideID    = "61000000-0000-4000-8000-000000000502"
		supArchivedOnlyID  = "61000000-0000-4000-8000-000000000503"
		supRevokedMemberID = "61000000-0000-4000-8000-000000000504"

		pathID       = "61000000-0000-4000-8000-000000000601"
		subjectID    = "61000000-0000-4000-8000-000000000602"
		skillInScope = "61000000-0000-4000-8000-000000000603"
		skillOut     = "61000000-0000-4000-8000-000000000604"
		questionID1  = "61000000-0000-4000-8000-000000000605"
		questionID2  = "61000000-0000-4000-8000-000000000606"
		questionID3  = "61000000-0000-4000-8000-000000000607"
		assessmentID = "61000000-0000-4000-8000-000000000701"
	)

	fixtures := []string{
		`INSERT INTO users(id,email,name,password_hash,status) VALUES
		 ('` + studentA1 + `','sup-stu-a1@example.invalid','طالب أول أ','test-only','active'),
		 ('` + studentA2 + `','sup-stu-a2@example.invalid','طالب أول ب','test-only','active'),
		 ('` + studentA3 + `','sup-stu-a3@example.invalid','طالب خارج النطاق','test-only','active'),
		 ('` + studentSuspended + `','sup-stu-susp@example.invalid','طالب موقوف','test-only','active'),
		 ('` + studentArchived + `','sup-stu-arch@example.invalid','طالب فصل مؤرشف','test-only','active'),
		 ('` + studentB1 + `','sup-stu-b1@example.invalid','طالب مدرسة ب','test-only','active'),
		 ('` + teacherID + `','sup-teacher@example.invalid','معلم','test-only','active'),
		 ('` + supClassMultiID + `','sup-class@example.invalid','مشرف فصول','test-only','active'),
		 ('` + supSchoolWideID + `','sup-school@example.invalid','مشرف مدرسة','test-only','active'),
		 ('` + supArchivedOnlyID + `','sup-arch@example.invalid','مشرف مؤرشف','test-only','active'),
		 ('` + supRevokedMemberID + `','sup-rev@example.invalid','مشرف ملغى','test-only','active')`,

		`INSERT INTO schools(id,code,name,status) VALUES
		 ('` + schoolA + `','SUP-SCH-A','مدرسة المئة أ','active'),
		 ('` + schoolB + `','SUP-SCH-B','مدرسة المئة ب','active')`,

		`INSERT INTO classes(id,school_id,code,name,status) VALUES
		 ('` + classA1 + `','` + schoolA + `','C-A1','الأول أ','active'),
		 ('` + classA2 + `','` + schoolA + `','C-A2','الأول ب','active'),
		 ('` + classA3 + `','` + schoolA + `','C-A3','الأول ج','active'),
		 ('` + classArchived + `','` + schoolA + `','C-ARCH','فصل مؤرشف','archived'),
		 ('` + classB1 + `','` + schoolB + `','C-B1','الثاني أ','active')`,

		`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES
		 ('` + schoolA + `','` + studentA1 + `','student','active'),
		 ('` + schoolA + `','` + studentA2 + `','student','active'),
		 ('` + schoolA + `','` + studentA3 + `','student','active'),
		 ('` + schoolA + `','` + studentSuspended + `','student','suspended'),
		 ('` + schoolA + `','` + studentArchived + `','student','active'),
		 ('` + schoolB + `','` + studentB1 + `','student','active'),
		 ('` + schoolA + `','` + supClassMultiID + `','supervisor','active'),
		 ('` + schoolA + `','` + supSchoolWideID + `','supervisor','active'),
		 ('` + schoolA + `','` + supArchivedOnlyID + `','supervisor','active'),
		 ('` + schoolA + `','` + supRevokedMemberID + `','supervisor','revoked')`,

		`INSERT INTO class_memberships(class_id,user_id,status) VALUES
		 ('` + classA1 + `','` + studentA1 + `','active'),
		 ('` + classA2 + `','` + studentA2 + `','active'),
		 ('` + classA3 + `','` + studentA3 + `','active'),
		 ('` + classA1 + `','` + studentSuspended + `','active'),
		 ('` + classArchived + `','` + studentArchived + `','active'),
		 ('` + classB1 + `','` + studentB1 + `','active')`,

		`INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES
		 ('` + schoolA + `','` + supClassMultiID + `','class','` + classA1 + `','active'),
		 ('` + schoolA + `','` + supClassMultiID + `','class','` + classA2 + `','active'),
		 ('` + schoolA + `','` + supClassMultiID + `','class','` + classA3 + `','revoked'),
		 ('` + schoolA + `','` + supSchoolWideID + `','school',NULL,'active'),
		 ('` + schoolA + `','` + supArchivedOnlyID + `','class','` + classArchived + `','active'),
		 ('` + schoolA + `','` + supRevokedMemberID + `','class','` + classA1 + `','active')`,

		`INSERT INTO paths(id,code,name,status) VALUES ('` + pathID + `','SUP-PATH','مسار القدرات','active')`,
		`INSERT INTO subjects(id,path_id,code,name,status) VALUES ('` + subjectID + `','` + pathID + `','SUP-SUBJ','الرياضيات','active')`,
		`INSERT INTO skills(id,subject_id,code,name,kind,status) VALUES
		 ('` + skillInScope + `','` + subjectID + `','SUP-SK1','الجبر المصرح','main','active'),
		 ('` + skillOut + `','` + subjectID + `','SUP-SK2','مهارة سرية خارج النطاق','main','active')`,
		`INSERT INTO questions(id,question_code,owner_type,workflow_status,current_version) VALUES
		 ('` + questionID1 + `','SUP-Q-1','platform','approved',1),
		 ('` + questionID2 + `','SUP-Q-2','platform','approved',1),
		 ('` + questionID3 + `','SUP-Q-3','platform','approved',1)`,
		`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES
		 ('` + questionID1 + `',1,'mcq','سؤال تجريبي ١',0),
		 ('` + questionID2 + `',1,'mcq','سؤال تجريبي ٢',0),
		 ('` + questionID3 + `',1,'mcq','سؤال تجريبي ٣',0)`,

		`INSERT INTO assessments(id,assessment_code,owner_type,owner_school_id,workflow_status,current_version,published_version,is_published) VALUES
		 ('` + assessmentID + `','SUP-ASM-1','school','` + schoolA + `','approved',1,1,true)`,
		`INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at) VALUES
		 ('` + assessmentID + `',1,'اختبار قياس الفصول','` + pathID + `','` + subjectID + `','normal','exam','published',now())`,

		// assignA1 -> classA1, assignA3 -> classA3, assignB1 -> schoolB/classB1
		`INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,status,created_by) VALUES
		 ('61000000-0000-4000-8000-000000000801','` + assessmentID + `',1,'` + schoolA + `','active','` + teacherID + `'),
		 ('61000000-0000-4000-8000-000000000802','` + assessmentID + `',1,'` + schoolA + `','active','` + teacherID + `'),
		 ('61000000-0000-4000-8000-000000000803','` + assessmentID + `',1,'` + schoolB + `','active','` + teacherID + `')`,
		`INSERT INTO assessment_assignment_classes(assignment_id,class_id) VALUES
		 ('61000000-0000-4000-8000-000000000801','` + classA1 + `'),
		 ('61000000-0000-4000-8000-000000000802','` + classA3 + `'),
		 ('61000000-0000-4000-8000-000000000803','` + classB1 + `')`,

		// sessionA2 -> classA2, sessionA3 -> classA3
		`INSERT INTO assessment_sessions(id,assessment_id,assessment_version,channel,session_code,status,school_id,class_id,created_by) VALUES
		 ('61000000-0000-4000-8000-000000000811','` + assessmentID + `',1,'live','SUP-LIVE-A2','closed','` + schoolA + `','` + classA2 + `','` + teacherID + `'),
		 ('61000000-0000-4000-8000-000000000812','` + assessmentID + `',1,'live','SUP-LIVE-A3','closed','` + schoolA + `','` + classA3 + `','` + teacherID + `')`,

		// Attempts:
		// 901: studentA1 via assignA1 (IN SCOPE classA1, score 80, passed)
		// 902: studentA2 via sessionA2 (IN SCOPE classA2, score 60, failed)
		// 903: studentA1 via sessionA3 (OUT OF SCOPE classA3 session even though studentA1 is in classA1!)
		// 904: studentA2 via assignA3 (OUT OF SCOPE classA3 assignment!)
		// 905: studentA3 via assignA1 (OUT OF SCOPE studentA3 in classA3!)
		// 906: studentA3 via assignA3 (OUT OF SCOPE classA3)
		// 907: studentB1 via assignB1 (OUT OF SCOPE schoolB)
		`INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,session_id,attempt_number,status,submitted_at) VALUES
		 ('61000000-0000-4000-8000-000000000901','` + assessmentID + `',1,'` + studentA1 + `','61000000-0000-4000-8000-000000000801',NULL,1,'submitted',now()),
		 ('61000000-0000-4000-8000-000000000902','` + assessmentID + `',1,'` + studentA2 + `',NULL,'61000000-0000-4000-8000-000000000811',1,'submitted',now()),
		 ('61000000-0000-4000-8000-000000000903','` + assessmentID + `',1,'` + studentA1 + `',NULL,'61000000-0000-4000-8000-000000000812',1,'submitted',now()),
		 ('61000000-0000-4000-8000-000000000904','` + assessmentID + `',1,'` + studentA2 + `','61000000-0000-4000-8000-000000000802',NULL,1,'submitted',now()),
		 ('61000000-0000-4000-8000-000000000905','` + assessmentID + `',1,'` + studentA3 + `','61000000-0000-4000-8000-000000000801',NULL,1,'submitted',now()),
		 ('61000000-0000-4000-8000-000000000906','` + assessmentID + `',1,'` + studentA3 + `','61000000-0000-4000-8000-000000000802',NULL,1,'submitted',now()),
		 ('61000000-0000-4000-8000-000000000907','` + assessmentID + `',1,'` + studentB1 + `','61000000-0000-4000-8000-000000000803',NULL,1,'submitted',now())`,

		`INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed,finalized_at) VALUES
		 ('61000000-0000-4000-8000-000000000901','` + assessmentID + `',1,'` + studentA1 + `',80,10,8,2,0,true,now()-interval '10 minutes'),
		 ('61000000-0000-4000-8000-000000000902','` + assessmentID + `',1,'` + studentA2 + `',60,10,6,4,0,false,now()-interval '9 minutes'),
		 ('61000000-0000-4000-8000-000000000903','` + assessmentID + `',1,'` + studentA1 + `',20,10,2,8,0,false,now()-interval '8 minutes'),
		 ('61000000-0000-4000-8000-000000000904','` + assessmentID + `',1,'` + studentA2 + `',10,10,1,9,0,false,now()-interval '7 minutes'),
		 ('61000000-0000-4000-8000-000000000905','` + assessmentID + `',1,'` + studentA3 + `',15,10,1,9,0,false,now()-interval '6 minutes'),
		 ('61000000-0000-4000-8000-000000000906','` + assessmentID + `',1,'` + studentA3 + `',25,10,2,8,0,false,now()-interval '5 minutes'),
		 ('61000000-0000-4000-8000-000000000907','` + assessmentID + `',1,'` + studentB1 + `',100,10,10,0,0,true,now()-interval '4 minutes')`,

		`INSERT INTO mastery_evidence(id,student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at) VALUES
		 ('61000000-0000-4000-8000-000000000a01','` + studentA1 + `','assessment','61000000-0000-4000-8000-000000000901','` + assessmentID + `',1,'` + questionID1 + `',1,'` + pathID + `','` + subjectID + `',true,false,now()-interval '30 minutes'),
		 ('61000000-0000-4000-8000-000000000a02','` + studentA1 + `','assessment','61000000-0000-4000-8000-000000000901','` + assessmentID + `',1,'` + questionID2 + `',1,'` + pathID + `','` + subjectID + `',true,false,now()-interval '29 minutes'),
		 ('61000000-0000-4000-8000-000000000a03','` + studentA1 + `','assessment','61000000-0000-4000-8000-000000000901','` + assessmentID + `',1,'` + questionID3 + `',1,'` + pathID + `','` + subjectID + `',true,false,now()-interval '28 minutes'),
		 ('61000000-0000-4000-8000-000000000a04','` + studentA3 + `','assessment','61000000-0000-4000-8000-000000000906','` + assessmentID + `',1,'` + questionID1 + `',1,'` + pathID + `','` + subjectID + `',true,false,now()-interval '27 minutes'),
		 ('61000000-0000-4000-8000-000000000a05','` + studentA3 + `','assessment','61000000-0000-4000-8000-000000000906','` + assessmentID + `',1,'` + questionID2 + `',1,'` + pathID + `','` + subjectID + `',true,false,now()-interval '26 minutes'),
		 ('61000000-0000-4000-8000-000000000a06','` + studentA3 + `','assessment','61000000-0000-4000-8000-000000000906','` + assessmentID + `',1,'` + questionID3 + `',1,'` + pathID + `','` + subjectID + `',true,false,now()-interval '25 minutes')`,

		`INSERT INTO mastery_evidence_skills(evidence_id,skill_id) VALUES
		 ('61000000-0000-4000-8000-000000000a01','` + skillInScope + `'),
		 ('61000000-0000-4000-8000-000000000a02','` + skillInScope + `'),
		 ('61000000-0000-4000-8000-000000000a03','` + skillInScope + `'),
		 ('61000000-0000-4000-8000-000000000a04','` + skillOut + `'),
		 ('61000000-0000-4000-8000-000000000a05','` + skillOut + `'),
		 ('61000000-0000-4000-8000-000000000a06','` + skillOut + `')`,
	}
	for _, stmt := range fixtures {
		if _, err := tx.Exec(ctx, stmt); err != nil {
			t.Fatalf("seed fixture failed: %v\nSQL: %s", err, stmt)
		}
	}

	svc := reportingapp.NewService(&ReportRepository{db: tx})
	supClassActor := identity.User{ID: supClassMultiID, Roles: []identity.Role{identity.RoleSupervisor}}

	// 1. Positive: class-scoped supervisor requesting schoolId without classId receives union of authorized classes (classA1 + classA2), zero leak.
	unionOverview, err := svc.Overview(ctx, supClassActor, reporting.Query{SchoolID: schoolA})
	if err != nil {
		t.Fatalf("expected class-scoped union overview to succeed without classId, got %v", err)
	}
	if unionOverview.Scope.Kind != reporting.ScopeSupervisor || unionOverview.Scope.SchoolID != schoolA || unionOverview.Scope.ClassID != "" {
		t.Fatalf("unexpected union scope summary: %+v", unionOverview.Scope)
	}
	if unionOverview.Scope.StudentCount != 2 || unionOverview.Scope.SampledStudentCount != 2 {
		t.Fatalf("expected 2 authorized students in union (classA1 + classA2), got %+v", unionOverview.Scope)
	}
	if unionOverview.Assessment.ResultCount != 2 || unionOverview.Assessment.AttemptCount != 2 ||
		unionOverview.Assessment.AverageScore != 70 || unionOverview.Assessment.Passed != 1 || unionOverview.Assessment.Failed != 1 {
		t.Fatalf("out-of-scope attempts/results leaked into union overview: %+v", unionOverview.Assessment)
	}
	if len(unionOverview.WeakestSkills) != 1 || unionOverview.WeakestSkills[0].SkillID != skillInScope {
		t.Fatalf("unexpected weakestSkills (possible out-of-scope leak): %+v", unionOverview.WeakestSkills)
	}

	unionResults, err := svc.Results(ctx, supClassActor, reporting.Query{SchoolID: schoolA}, 1, 20)
	if err != nil {
		t.Fatalf("expected class-scoped union results to succeed, got %v", err)
	}
	if unionResults.Total != 2 || len(unionResults.Items) != 2 {
		t.Fatalf("expected exactly 2 in-scope results, got %+v", unionResults)
	}
	for _, item := range unionResults.Items {
		if item.StudentID != studentA1 && item.StudentID != studentA2 {
			t.Fatalf("unauthorized student leaked into results: %+v", item)
		}
		if item.AttemptID != "61000000-0000-4000-8000-000000000901" && item.AttemptID != "61000000-0000-4000-8000-000000000902" {
			t.Fatalf("unauthorized attempt leaked into results: %+v", item)
		}
	}

	// 2. Positive: narrowing to single authorized class works (including uppercase UUID query matching).
	classOneOverview, err := svc.Overview(ctx, supClassActor, reporting.Query{SchoolID: schoolA, ClassID: strings.ToUpper(classA1)})
	if err != nil {
		t.Fatalf("expected authorized single-class overview to succeed, got %v", err)
	}
	if classOneOverview.Scope.StudentCount != 1 || classOneOverview.Assessment.ResultCount != 1 || classOneOverview.Assessment.AverageScore != 80 {
		t.Fatalf("unexpected single-class metrics for classA1: %+v", classOneOverview)
	}

	classTwoResults, err := svc.Results(ctx, supClassActor, reporting.Query{SchoolID: schoolA, ClassID: classA2}, 1, 20)
	if err != nil {
		t.Fatalf("expected authorized single-class results for classA2 to succeed, got %v", err)
	}
	if classTwoResults.Total != 1 || len(classTwoResults.Items) != 1 || classTwoResults.Items[0].StudentID != studentA2 {
		t.Fatalf("unexpected classA2 results: %+v", classTwoResults)
	}

	// A requested exam ID must never export or display other school results.
	filtered, err := svc.Results(ctx, supClassActor, reporting.Query{SchoolID: schoolA, AssessmentID: assessmentID}, 1, 20)
	if err != nil || filtered.Total != unionResults.Total {
		t.Fatalf("exact assessment report lost intended rows: %+v %v", filtered, err)
	}
	none, err := svc.Results(ctx, supClassActor, reporting.Query{SchoolID: schoolA, AssessmentID: "61000000-0000-4000-8000-000000099999"}, 1, 20)
	if err != nil || none.Total != 0 {
		t.Fatalf("unknown assessment returned other results: %+v %v", none, err)
	}

	// 3. Negative security: unauthorized/revoked/archived/cross-school classes or schools must fail with ErrForbidden (403).
	forbiddenQueries := []struct {
		name  string
		query reporting.Query
	}{
		{name: "unauthorized class in same school", query: reporting.Query{SchoolID: schoolA, ClassID: classA3}},
		{name: "archived class in same school", query: reporting.Query{SchoolID: schoolA, ClassID: classArchived}},
		{name: "class in another school", query: reporting.Query{SchoolID: schoolA, ClassID: classB1}},
		{name: "another school without class", query: reporting.Query{SchoolID: schoolB}},
		{name: "missing schoolId", query: reporting.Query{}},
	}
	for _, tc := range forbiddenQueries {
		if _, err := svc.Overview(ctx, supClassActor, tc.query); !errors.Is(err, reporting.ErrForbidden) {
			t.Fatalf("%s: expected Overview ErrForbidden, got %v", tc.name, err)
		}
		if tc.query.SchoolID != "" || tc.query.ClassID == "" {
			if _, err := svc.Results(ctx, supClassActor, tc.query, 1, 20); !errors.Is(err, reporting.ErrForbidden) {
				t.Fatalf("%s: expected Results ErrForbidden, got %v", tc.name, err)
			}
		}
	}

	var csvOut strings.Builder
	if _, err := svc.ExportCSV(ctx, supClassActor, reporting.Query{SchoolID: schoolA}, &csvOut); !errors.Is(err, reporting.ErrForbidden) || csvOut.Len() != 0 {
		t.Fatalf("supervisor export must stay forbidden, err=%v len=%d", err, csvOut.Len())
	}

	// 4. School-scoped supervisor must still see whole school but reject foreign/archived classId.
	supSchoolActor := identity.User{ID: supSchoolWideID, Roles: []identity.Role{identity.RoleSupervisor}}
	schoolWideOverview, err := svc.Overview(ctx, supSchoolActor, reporting.Query{SchoolID: schoolA})
	if err != nil {
		t.Fatalf("school-wide supervisor failed: %v", err)
	}
	if schoolWideOverview.Scope.StudentCount < 3 || schoolWideOverview.Assessment.ResultCount != 6 {
		t.Fatalf("unexpected school-wide supervisor metrics: %+v", schoolWideOverview)
	}
	for _, badClass := range []string{classB1, classArchived} {
		if _, err := svc.Overview(ctx, supSchoolActor, reporting.Query{SchoolID: schoolA, ClassID: badClass}); !errors.Is(err, reporting.ErrForbidden) {
			t.Fatalf("school-wide supervisor with invalid/foreign class %s must return ErrForbidden, got %v", badClass, err)
		}
	}

	// An orphaned scope must not become a reporting permission on its own.
	if _, err := tx.Exec(ctx, `DELETE FROM school_memberships WHERE school_id=$1::uuid AND user_id=$2::uuid AND role='supervisor'`, schoolA, supSchoolWideID); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Overview(ctx, supSchoolActor, reporting.Query{SchoolID: schoolA}); !errors.Is(err, reporting.ErrForbidden) {
		t.Fatalf("orphaned scope must fail closed: %v", err)
	}

	// 5. Archived-only class scope and revoked membership supervisor must fail closed.
	for _, deniedUser := range []string{supArchivedOnlyID, supRevokedMemberID} {
		actor := identity.User{ID: deniedUser, Roles: []identity.Role{identity.RoleSupervisor}}
		if _, err := svc.Overview(ctx, actor, reporting.Query{SchoolID: schoolA}); !errors.Is(err, reporting.ErrForbidden) {
			t.Fatalf("revoked/archived supervisor %s must fail closed with ErrForbidden, got %v", deniedUser, err)
		}
	}
}
