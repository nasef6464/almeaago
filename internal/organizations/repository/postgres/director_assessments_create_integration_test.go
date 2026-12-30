package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

type directorAssessmentAuditProbe struct{ calls int }

func (a *directorAssessmentAuditProbe) WriteTx(_ context.Context, _ pgx.Tx, _ operations.AuditEvent) error {
	a.calls++
	return nil
}

type directorAssessmentAuditErrorProbe struct{ calls int }

func (a *directorAssessmentAuditErrorProbe) WriteTx(_ context.Context, _ pgx.Tx, _ operations.AuditEvent) error {
	a.calls++
	return errors.New("director assessment audit write failed")
}

// Real public migrations, real deferrable foreign keys. Every fixture row
// belongs to this transaction and vanishes on rollback, including successes.
func TestDirectorCreateAssessmentPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies all migrations")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())

	const school = "00000000-0000-0000-0000-000000001001"
	const otherSchool = "00000000-0000-0000-0000-000000001002"
	const director = "00000000-0000-0000-0000-000000001003"
	const classA = "00000000-0000-0000-0000-000000001101"
	const classB = "00000000-0000-0000-0000-000000001102"
	const classC = "00000000-0000-0000-0000-000000001103"
	const inactiveClass = "00000000-0000-0000-0000-000000001104"
	const path = "00000000-0000-0000-0000-000000001201"
	const otherPath = "00000000-0000-0000-0000-000000001202"
	const subject = "00000000-0000-0000-0000-000000001203"
	const otherSubject = "00000000-0000-0000-0000-000000001204"
	const goodQuestion = "00000000-0000-0000-0000-000000001301"
	const draftQuestion = "00000000-0000-0000-0000-000000001302"
	const wrongQuestion = "00000000-0000-0000-0000-000000001303"
	const ownSchoolQuestion = "00000000-0000-0000-0000-000000001304"
	const foreignSchoolQuestion = "00000000-0000-0000-0000-000000001305"
	const foreignTeacherQuestion = "00000000-0000-0000-0000-000000001306"
	const foreignTeacher = "00000000-0000-0000-0000-000000001009"
	const releasedFigure = "00000000-0000-0000-0000-000000001501"
	const pendingFigure = "00000000-0000-0000-0000-000000001502"
	const key = "00000000-0000-0000-0000-000000001401"

	fixtures := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id,email,name,password_hash) VALUES ($1,'assessment-director@ci.invalid','مدير اختبارات','test-only'),($2,'foreign-teacher@ci.invalid','معلم خارجي','test-only')`, []any{director, foreignTeacher}},
		{`INSERT INTO schools(id,code,name) VALUES ($1,'ASSESS-A','مدرسة أ'),($2,'ASSESS-B','مدرسة ب')`, []any{school, otherSchool}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES ($1,$2,'ASSESS-A1','فصل أ','active'),($3,$4,'ASSESS-B1','فصل ب','active'),($5,$2,'ASSESS-A2','فصل آخر','active'),($6,$2,'ASSESS-A3','فصل غير نشط','archived')`, []any{classA, school, classB, otherSchool, classC, inactiveClass}},
		{`INSERT INTO paths(id,code,name) VALUES ($1,'ASSESS-P1','قدرات'),($2,'ASSESS-P2','تحصيلي')`, []any{path, otherPath}},
		{`INSERT INTO subjects(id,path_id,code,name) VALUES ($1,$2,'ASSESS-S1','رياضيات'),($3,$4,'ASSESS-S2','علوم')`, []any{subject, path, otherSubject, otherPath}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES ($1,$2,'school_admin','active')`, []any{school, director}},
		{`INSERT INTO school_membership_permissions(membership_id,permission) SELECT id,'SCHOOL_ASSESSMENTS_MANAGE' FROM school_memberships WHERE school_id=$1 AND user_id=$2 AND role='school_admin'`, []any{school, director}},
		{`INSERT INTO school_contracts(school_id,status) VALUES ($1,'active')`, []any{school}},
		{`INSERT INTO school_contract_modules(contract_id,module_code,enabled) SELECT id,'SCHOOL_ASSESSMENTS',true FROM school_contracts WHERE school_id=$1`, []any{school}},
		{`INSERT INTO questions(id,question_code,current_version,workflow_status,owner_type,owner_id,path_id,subject_id) VALUES
		 ($1,'ASSESS-Q1',1,'approved','platform',NULL,$7,$8),($2,'ASSESS-Q2',1,'draft','platform',NULL,$7,$8),($3,'ASSESS-Q3',1,'approved','platform',NULL,$9,$10),($4,'ASSESS-Q4-OWN',1,'approved','school',$11,$7,$8),($5,'ASSESS-Q5-OTHER-SCH',1,'approved','school',$12,$7,$8),($6,'ASSESS-Q6-TCH',1,'approved','teacher',$13,$7,$8)`, []any{goodQuestion, draftQuestion, wrongQuestion, ownSchoolQuestion, foreignSchoolQuestion, foreignTeacherQuestion, path, subject, otherPath, otherSubject, school, otherSchool, foreignTeacher}},
		{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES
		 ($1,1,'mcq','سؤال معتمد',0),($2,1,'mcq','سؤال غير معتمد',0),($3,1,'mcq','سؤال من مسار آخر',0),($4,1,'mcq','سؤال مدرستنا',0),($5,1,'mcq','سؤال مدرسة أجنبية',0),($6,1,'mcq','سؤال معلم خاص',0)`, []any{goodQuestion, draftQuestion, wrongQuestion, ownSchoolQuestion, foreignSchoolQuestion, foreignTeacherQuestion}},
		{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ($1,2,'mcq','unpublished replacement marker',1)`, []any{goodQuestion}},
		{`INSERT INTO assets(id,object_key,public_url,mime_type,size_bytes,status) VALUES
		    ($1,'assessment-test/released.png','https://example.invalid/released.png','image/png',25,'active'),
		    ($2,'assessment-test/pending.png','https://example.invalid/pending.png','image/png',25,'active')`, []any{releasedFigure, pendingFigure}},
		{`UPDATE question_versions SET image_asset_id=$2, image_alt='الرسم المعتمد', options_embedded_in_image=false,
		    explanation='PRIVATE-EXPLANATION-SENTINEL', source_meta='{"private":"PRIVATE-SOURCE-SENTINEL","learnerPresentation":{"mathDirection":"rtl","numericStyle":"arabic-indic","showOptionText":false,"unknown":"PRIVATE-NESTED-SENTINEL"}}'
		    WHERE question_id=$1 AND version=1`, []any{goodQuestion, releasedFigure}},
		{`UPDATE question_versions SET image_asset_id=$2, image_alt='الرسم الجديد', options_embedded_in_image=true,
		    source_meta='{"learnerPresentation":{"mathDirection":"ltr","numericStyle":"western"}}' WHERE question_id=$1 AND version=2`, []any{goodQuestion, pendingFigure}},
		{`UPDATE question_versions SET source_meta='{"learnerPresentation":{"mathDirection":"invalid"}}',options_embedded_in_image=true
		    WHERE question_id=$1 AND version=1`, []any{ownSchoolQuestion}},
		{`INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES ($1,1,$2,$3)`, []any{goodQuestion, path, subject}},
		{`UPDATE questions SET current_version=2,published_version=1,workflow_status='pending_review',path_id=$2,subject_id=$3 WHERE id=$1`, []any{goodQuestion, otherPath, otherSubject}},
	}
	for _, fixture := range fixtures {
		if _, err := tx.Exec(ctx, fixture.sql, fixture.args...); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := tx.Exec(ctx, `SET CONSTRAINTS ALL IMMEDIATE`); err != nil {
		t.Fatal(err)
	}
	// The assessment references its version and vice versa. Production starts
	// with deferred constraints; explicitly restore that state for this fixture.
	if _, err := tx.Exec(ctx, `SET CONSTRAINTS ALL DEFERRED`); err != nil {
		t.Fatal(err)
	}
	// The picker must not leak drafts, other paths, foreign schools, or private teacher banks.
	page, err := listDirectorAssessmentQuestions(ctx, tx, director, school, path, subject, "", 1, 10)
	if err != nil || len(page.Items) != 2 || page.HasMore {
		t.Fatalf("incorrect approved picker scope (expected platform + own school): %+v err=%v", page, err)
	}
	foundReleased := false
	for _, item := range page.Items {
		if item.ID == foreignSchoolQuestion || item.ID == foreignTeacherQuestion || item.ID == draftQuestion || item.ID == wrongQuestion {
			t.Fatalf("picker leaked unauthorized question %s", item.ID)
		}
		if item.ID == goodQuestion {
			foundReleased = item.CurrentVersion == 1 && item.Text == "سؤال معتمد"
			encoded, err := json.Marshal(item)
			if err != nil {
				t.Fatal(err)
			}
			var projected map[string]any
			if err = json.Unmarshal(encoded, &projected); err != nil {
				t.Fatal(err)
			}
			presentation, ok := projected["learnerPresentation"].(map[string]any)
			if !ok || presentation["mathDirection"] != "rtl" || presentation["numericStyle"] != "arabic-indic" || presentation["showOptionText"] != false ||
				projected["pathCode"] != "ASSESS-P1" || projected["optionsEmbeddedInImage"] != false ||
				projected["imageAssetId"] != releasedFigure || projected["imageUrl"] != "https://example.invalid/released.png" || projected["imageAlt"] != "الرسم المعتمد" {
				t.Fatalf("released picker presentation differs from pinned version: %s", encoded)
			}
			for _, key := range []string{"sourceMeta", "aiContext", "correctOptionIndex", "explanation", "hint", "solvingStrategy", "options"} {
				if _, leaked := projected[key]; leaked {
					t.Fatalf("picker leaked %s: %s", key, encoded)
				}
			}
			if _, leaked := presentation["unknown"]; leaked {
				t.Fatalf("untyped nested metadata leaked: %s", encoded)
			}
		}
		if item.ID == ownSchoolQuestion {
			encoded, err := json.Marshal(item)
			if err != nil {
				t.Fatal(err)
			}
			var projected map[string]any
			if err = json.Unmarshal(encoded, &projected); err != nil {
				t.Fatal(err)
			}
			if projected["learnerPresentation"] != nil || projected["optionsEmbeddedInImage"] != true {
				t.Fatalf("invalid legacy presentation should be omitted, not guessed: %s", encoded)
			}
		}
	}
	if !foundReleased {
		t.Fatal("picker must return the released version and text within its original subject")
	}
	pendingSearch, err := listDirectorAssessmentQuestions(ctx, tx, director, school, path, subject, "unpublished replacement marker", 1, 10)
	if err != nil || len(pendingSearch.Items) != 0 {
		t.Fatalf("picker searched unpublished replacement text: %+v err=%v", pendingSearch, err)
	}
	deniedPage, err := listDirectorAssessmentQuestions(ctx, tx, director, otherSchool, path, subject, "", 1, 10)
	if err != nil || len(deniedPage.Items) != 0 {
		t.Fatalf("cross-school picker disclosed items: %+v err=%v", deniedPage, err)
	}
	filtered, err := listDirectorAssessmentQuestions(ctx, tx, director, school, path, subject, "not-matching", 1, 10)
	if err != nil || len(filtered.Items) != 0 {
		t.Fatalf("picker search filter bypassed: %+v err=%v", filtered, err)
	}
	secondPage, err := listDirectorAssessmentQuestions(ctx, tx, director, school, path, subject, "", 2, 2)
	if err != nil || len(secondPage.Items) != 0 {
		t.Fatalf("picker pagination leaked earlier page: %+v err=%v", secondPage, err)
	}

	probe := &directorAssessmentAuditProbe{}
	valid := org.DirectorAssessmentCreate{
		Title: "اختبار الفصل", ClassID: classA, TargetScope: "class",
		PathID: path, SubjectID: subject, QuestionIDs: []string{goodQuestion}, RequestKey: key,
	}
	created, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, valid)
	if err != nil {
		t.Fatal(err)
	}
	if created.AssessmentID == "" || created.ClassID != classA || created.TargetScope != "class" || probe.calls != 1 {
		t.Fatalf("wrong class-created contract: %+v audits=%d", created, probe.calls)
	}
	var published, wholeSchool bool
	var owner, audienceClass string
	if err := tx.QueryRow(ctx, `SELECT is_published,owner_school_id::text FROM assessments WHERE id=$1::uuid`, created.AssessmentID).Scan(&published, &owner); err != nil {
		t.Fatal(err)
	}
	if err := tx.QueryRow(ctx, `SELECT aa.targets_entire_school,c.class_id::text FROM assessment_assignments aa JOIN assessment_assignment_classes c ON c.assignment_id=aa.id WHERE aa.assessment_id=$1::uuid`, created.AssessmentID).Scan(&wholeSchool, &audienceClass); err != nil {
		t.Fatal(err)
	}
	if !published || owner != school || wholeSchool || audienceClass != classA {
		t.Fatalf("incorrect persisted class audience: published=%v owner=%s whole=%v class=%s", published, owner, wholeSchool, audienceClass)
	}
	definition, err := readDirectorAssessmentDefinition(ctx, tx, director, school, created.AssessmentID)
	if err != nil || definition.AssessmentID != created.AssessmentID || definition.Title != valid.Title ||
		definition.PathID != path || definition.SubjectID != subject || definition.TargetScope != "class" ||
		len(definition.ClassIDs) != 1 || definition.ClassIDs[0] != classA || len(definition.QuestionIDs) != 1 ||
		definition.QuestionIDs[0] != goodQuestion || len(definition.QuestionVersions) != 1 || definition.QuestionVersions[0] != 1 ||
		!definition.IsPublished || !definition.CanManage || definition.CanEditContent || definition.CanClone ||
		definition.Settings.MaxAttempts == nil || *definition.Settings.MaxAttempts != 3 {
		t.Fatalf("published school definition did not roundtrip: %+v err=%v", definition, err)
	}
	if _, err := readDirectorAssessmentDefinition(ctx, tx, director, otherSchool, created.AssessmentID); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("foreign school must not read assessment definition: %v", err)
	}
	if _, err := readDirectorAssessmentDefinition(ctx, tx, "00000000-0000-0000-0000-000000009999", school, created.AssessmentID); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("non-director must not read assessment definition: %v", err)
	}

	repeat, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, valid)
	if err != nil || repeat.AssessmentID != created.AssessmentID || probe.calls != 1 {
		t.Fatalf("same request key must be idempotent: %+v err=%v audits=%d", repeat, err, probe.calls)
	}
	conflicting := valid
	conflicting.Title = "اختبار مختلف بنفس المفتاح"
	if _, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, conflicting); !errors.Is(err, org.ErrConflict) {
		t.Fatalf("changed payload with same token must conflict: %v", err)
	}

	badCases := []struct {
		name   string
		write  org.DirectorAssessmentCreate
		school string
	}{
		{name: "cross-school classroom", write: func() org.DirectorAssessmentCreate {
			w := valid
			w.ClassID = classB
			w.RequestKey = "00000000-0000-0000-0000-000000001402"
			return w
		}(), school: school},
		{name: "question not approved", write: func() org.DirectorAssessmentCreate {
			w := valid
			w.QuestionIDs = []string{draftQuestion}
			w.RequestKey = "00000000-0000-0000-0000-000000001403"
			return w
		}(), school: school},
		{name: "wrong path question", write: func() org.DirectorAssessmentCreate {
			w := valid
			w.QuestionIDs = []string{wrongQuestion}
			w.RequestKey = "00000000-0000-0000-0000-000000001404"
			return w
		}(), school: school},
		{name: "wrong school permission", write: func() org.DirectorAssessmentCreate {
			w := valid
			w.RequestKey = "00000000-0000-0000-0000-000000001405"
			return w
		}(), school: otherSchool},
		{name: "foreign school private question", write: func() org.DirectorAssessmentCreate {
			w := valid
			w.QuestionIDs = []string{foreignSchoolQuestion}
			w.RequestKey = "00000000-0000-0000-0000-000000001415"
			return w
		}(), school: school},
		{name: "foreign teacher private question", write: func() org.DirectorAssessmentCreate {
			w := valid
			w.QuestionIDs = []string{foreignTeacherQuestion}
			w.RequestKey = "00000000-0000-0000-0000-000000001416"
			return w
		}(), school: school},
		{name: "mock foreign school private question", write: func() org.DirectorAssessmentCreate {
			w := valid
			w.AssessmentKind = "mock"
			w.MockCategory = "qudrat"
			w.SubjectID = ""
			w.QuestionIDs = nil
			w.Sections = []org.DirectorAssessmentSectionInput{{Title: "قسم", SubjectID: subject, QuestionIDs: []string{foreignSchoolQuestion}}}
			w.RequestKey = "00000000-0000-0000-0000-000000001417"
			return w
		}(), school: school},
	}
	for _, tc := range badCases {
		_, err := createDirectorAssessmentTx(ctx, tx, probe, director, tc.school, tc.write)
		if err == nil {
			t.Fatalf("%s accepted invalid school assessment", tc.name)
		}
	}

	schoolMode := valid
	schoolMode.RequestKey = "00000000-0000-0000-0000-000000001406"
	schoolMode.TargetScope = "school"
	schoolMode.ClassID = ""
	schoolMode.QuestionIDs = []string{goodQuestion, ownSchoolQuestion}
	schoolCreated, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, schoolMode)
	if err != nil {
		t.Fatal(err)
	}
	if err := tx.QueryRow(ctx, `SELECT targets_entire_school FROM assessment_assignments WHERE assessment_id=$1::uuid`, schoolCreated.AssessmentID).Scan(&wholeSchool); err != nil || !wholeSchool {
		t.Fatalf("whole-school assignment flag missing: %v", err)
	}

	// SCHOOL-005C3: one central assessment with two authorized class targets.
	central := valid
	central.RequestKey = "00000000-0000-0000-0000-000000001407"
	central.TargetScope = "classes"
	central.ClassID = ""
	central.ClassIDs = []string{classA, classC}
	centralCreated, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, central)
	if err != nil || centralCreated.TargetScope != "classes" || len(centralCreated.ClassIDs) != 2 || centralCreated.ClassID != "" {
		t.Fatalf("wrong central assignment result: %+v %v", centralCreated, err)
	}
	var centralClassCount int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM assessment_assignment_classes classes
	  JOIN assessment_assignments aa ON aa.id=classes.assignment_id
	  WHERE aa.assessment_id=$1::uuid`, centralCreated.AssessmentID).Scan(&centralClassCount); err != nil || centralClassCount != 2 {
		t.Fatalf("one school assignment must contain exactly two classes: count=%d err=%v", centralClassCount, err)
	}
	centralRepeat, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, central)
	if err != nil || centralRepeat.AssessmentID != centralCreated.AssessmentID || centralRepeat.TargetScope != "classes" || centralRepeat.ClassID != "" {
		t.Fatalf("central request must be idempotent: %+v err=%v", centralRepeat, err)
	}
	centralDefinition, err := readDirectorAssessmentDefinition(ctx, tx, director, school, centralCreated.AssessmentID)
	if err != nil || centralDefinition.TargetScope != "classes" || len(centralDefinition.ClassIDs) != 2 || len(centralDefinition.StudentIDs) != 0 {
		t.Fatalf("central exam lost multiple class targets: %+v err=%v", centralDefinition, err)
	}
	for _, tc := range []struct {
		classIDs []string
		key      string
	}{
		{[]string{classA, classB}, "00000000-0000-0000-0000-000000001408"},
		{[]string{classA, inactiveClass}, "00000000-0000-0000-0000-000000001409"},
	} {
		unauthorized := central
		unauthorized.ClassIDs = tc.classIDs
		unauthorized.RequestKey = tc.key
		if _, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, unauthorized); !errors.Is(err, org.ErrNotFound) {
			t.Fatalf("central exam admitted foreign/inactive class: %+v, error=%v", tc.classIDs, err)
		}
	}

	// SCHOOL-005C: the report shares the exact current school audience, but
	// counts at most the latest submitted assigned result per learner.
	const learnerA = "00000000-0000-0000-0000-000000001501"
	const learnerB = "00000000-0000-0000-0000-000000001502"
	const learnerC = "00000000-0000-0000-0000-000000001503"
	const outside = "00000000-0000-0000-0000-000000001504"
	const disabled = "00000000-0000-0000-0000-000000001505"
	_, err = tx.Exec(ctx, `INSERT INTO users(id,email,name,password_hash,status) VALUES
	 ($1,'report-a@ci.invalid','متعلم أ','test','active'),
	 ($2,'report-b@ci.invalid','متعلم ب','test','active'),
	 ($3,'report-c@ci.invalid','متعلم ج','test','active'),
	 ($4,'report-out@ci.invalid','خارج المدرسة','test','active'),
	 ($5,'report-disabled@ci.invalid','معطل','test','disabled')`, learnerA, learnerB, learnerC, outside, disabled)
	if err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES
	 ($1,$3,'student','active'),($1,$4,'student','active'),($1,$5,'student','active'),
	 ($2,$6,'student','active'),($1,$7,'student','active')`, school, otherSchool, learnerA, learnerB, learnerC, outside, disabled)
	if err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO class_memberships(class_id,user_id,status) VALUES
	 ($1,$2,'active'),($1,$3,'active'),($1,$4,'active'),($1,$5,'active'),($6,$7,'active')`, classA, learnerA, learnerB, outside, disabled, classC, learnerC)
	if err != nil {
		t.Fatal(err)
	}
	eligible, err := readDirectorAssessmentEligibleStudents(ctx, tx, director, school, "", 1, 2)
	if err != nil || eligible.Total != 3 || len(eligible.Items) != 2 || !eligible.HasMore || eligible.Items[0].Name == "" || eligible.Items[0].StudentID == outside || eligible.Items[0].StudentID == disabled {
		t.Fatalf("eligible student picker leaked/missed school learners: %+v error=%v", eligible, err)
	}
	searchEligible, err := readDirectorAssessmentEligibleStudents(ctx, tx, director, school, "متعلم ج", 1, 20)
	if err != nil || searchEligible.Total != 1 || len(searchEligible.Items) != 1 || searchEligible.Items[0].StudentID != learnerC || searchEligible.Items[0].ClassName != "فصل آخر" {
		t.Fatalf("named student search/class projection incorrect: %+v %v", searchEligible, err)
	}
	if escapedEligible, err := readDirectorAssessmentEligibleStudents(ctx, tx, director, school, "%", 1, 20); err != nil || escapedEligible.Total != 0 {
		t.Fatalf("wildcard student search was not escaped: %+v %v", escapedEligible, err)
	}
	if _, err := readDirectorAssessmentEligibleStudents(ctx, tx, director, otherSchool, "", 1, 20); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("cross-school candidate picker leaked student data: %v", err)
	}
	// SCHOOL-005C3B: one published assessment targets the union of class A
	// and one explicit learner in class C; foreign, disabled and staff-only
	// accounts must never become student targets.
	selected := valid
	selected.RequestKey = "00000000-0000-0000-0000-000000001410"
	selected.TargetScope = "selected"
	selected.ClassID = ""
	selected.ClassIDs = []string{classA}
	selected.StudentIDs = []string{learnerC}
	attemptLimit, scoreLimit, minuteLimit := 2, 75.0, 25
	noShuffle, hideAnswers, layout := false, false, "two_columns"
	selected.Settings = &org.DirectorAssessmentSettings{MaxAttempts: &attemptLimit, PassingScore: &scoreLimit, TimeLimitMinutes: &minuteLimit, RandomizeQuestions: &noShuffle, ShowAnswers: &hideAnswers, OptionLayout: &layout}
	selectedCreated, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, selected)
	if err != nil || selectedCreated.TargetScope != "selected" || len(selectedCreated.StudentIDs) != 1 || selectedCreated.StudentIDs[0] != learnerC {
		t.Fatalf("cannot publish selected school audience: %+v err=%v", selectedCreated, err)
	}
	var savedAttempts, savedSeconds int
	var savedScore float64
	var savedShuffle, savedAnswers bool
	var savedLayout string
	if err := tx.QueryRow(ctx, `SELECT max_attempts,passing_score::float8,time_limit_seconds,randomize_questions,show_answers,option_layout
	 FROM assessment_versions WHERE assessment_id=$1::uuid AND version=1`, selectedCreated.AssessmentID).
		Scan(&savedAttempts, &savedScore, &savedSeconds, &savedShuffle, &savedAnswers, &savedLayout); err != nil || savedAttempts != 2 || savedScore != 75 || savedSeconds != 1500 || savedShuffle || savedAnswers || savedLayout != "two_columns" {
		t.Fatalf("school exam settings were not persisted: attempts=%d score=%f seconds=%d shuffle=%v answers=%v layout=%q err=%v", savedAttempts, savedScore, savedSeconds, savedShuffle, savedAnswers, savedLayout, err)
	}
	practice := selected
	practice.RequestKey = "00000000-0000-0000-0000-000000001491"
	practice.NormalMode = "practice"
	practice.PracticeFeedbackMode = "after_answer"
	practiceCreated, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, practice)
	if err != nil {
		t.Fatalf("create school practice: %v", err)
	}
	practiceDef, err := readDirectorAssessmentDefinition(ctx, tx, director, school, practiceCreated.AssessmentID)
	if err != nil || practiceDef.NormalMode != "practice" || practiceDef.PracticeFeedbackMode != "after_answer" || len(practiceDef.StudentIDs) != 1 || practiceDef.StudentIDs[0] != learnerC {
		t.Fatalf("practice definition/audience mismatch: %+v %v", practiceDef, err)
	}
	practice.PracticeFeedbackMode = "after_submission"
	if _, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, practice); !errors.Is(err, org.ErrConflict) {
		t.Fatalf("feedback change must conflict with reused request key: %v", err)
	}
	var targetedClasses, targetedUsers int
	if err := tx.QueryRow(ctx, `SELECT (SELECT count(*) FROM assessment_assignment_classes ac WHERE ac.assignment_id=aa.id),
	 (SELECT count(*) FROM assessment_assignment_users au WHERE au.assignment_id=aa.id)
	 FROM assessment_assignments aa WHERE aa.assessment_id=$1::uuid`, selectedCreated.AssessmentID).Scan(&targetedClasses, &targetedUsers); err != nil || targetedClasses != 1 || targetedUsers != 1 {
		t.Fatalf("selected audience persistence mismatch: classes=%d users=%d err=%v", targetedClasses, targetedUsers, err)
	}
	selectedAgain, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, selected)
	if err != nil || selectedAgain.AssessmentID != selectedCreated.AssessmentID || selectedAgain.TargetScope != "selected" || len(selectedAgain.StudentIDs) != 1 {
		t.Fatalf("selected audience idempotency failed: %+v %v", selectedAgain, err)
	}
	selectedDefinition, err := readDirectorAssessmentDefinition(ctx, tx, director, school, selectedCreated.AssessmentID)
	if err != nil || selectedDefinition.TargetScope != "selected" || len(selectedDefinition.ClassIDs) != 1 || selectedDefinition.ClassIDs[0] != classA ||
		len(selectedDefinition.StudentIDs) != 1 || selectedDefinition.StudentIDs[0] != learnerC ||
		selectedDefinition.Settings.PassingScore == nil || *selectedDefinition.Settings.PassingScore != scoreLimit ||
		selectedDefinition.Settings.MaxAttempts == nil || *selectedDefinition.Settings.MaxAttempts != attemptLimit ||
		selectedDefinition.Settings.TimeLimitMinutes == nil || *selectedDefinition.Settings.TimeLimitMinutes != minuteLimit ||
		selectedDefinition.Settings.RandomizeQuestions == nil || *selectedDefinition.Settings.RandomizeQuestions ||
		selectedDefinition.Settings.ShowAnswers == nil || *selectedDefinition.Settings.ShowAnswers ||
		selectedDefinition.Settings.OptionLayout == nil || *selectedDefinition.Settings.OptionLayout != layout {
		t.Fatalf("selected school exam definition lost precise persisted settings/audience: %+v err=%v", selectedDefinition, err)
	}
	if _, err := tx.Exec(ctx, `SAVEPOINT school_definition_revoked_permission`); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM school_membership_permissions WHERE membership_id IN (
		SELECT id FROM school_memberships WHERE school_id=$1::uuid AND user_id=$2::uuid
	) AND permission='SCHOOL_ASSESSMENTS_MANAGE'`, school, director); err != nil {
		t.Fatal(err)
	}
	if _, err := readDirectorAssessmentDefinition(ctx, tx, director, school, selectedCreated.AssessmentID); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("revoked membership permission leaked definition: %v", err)
	}
	if _, err := tx.Exec(ctx, `ROLLBACK TO SAVEPOINT school_definition_revoked_permission`); err != nil {
		t.Fatal(err)
	}
	for index, studentID := range []string{outside, disabled, director} {
		bad := selected
		bad.StudentIDs = []string{studentID}
		bad.RequestKey = fmt.Sprintf("00000000-0000-0000-0000-00000000141%d", index+1)
		if _, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, bad); !errors.Is(err, org.ErrNotFound) {
			t.Fatalf("invalid explicit learner target %s was allowed: %v", studentID, err)
		}
	}
	var classAssignment, wholeAssignment string
	if err := tx.QueryRow(ctx, `SELECT id::text FROM assessment_assignments WHERE assessment_id=$1::uuid`, created.AssessmentID).Scan(&classAssignment); err != nil {
		t.Fatal(err)
	}
	if err := tx.QueryRow(ctx, `SELECT id::text FROM assessment_assignments WHERE assessment_id=$1::uuid`, schoolCreated.AssessmentID).Scan(&wholeAssignment); err != nil {
		t.Fatal(err)
	}
	const attemptOld = "00000000-0000-0000-0000-000000001601"
	const attemptNew = "00000000-0000-0000-0000-000000001602"
	const attemptSchoolB = "00000000-0000-0000-0000-000000001603"
	const foreignAssignment = "00000000-0000-0000-0000-000000001604"
	_, err = tx.Exec(ctx, `INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,created_by)
	 VALUES ($1,$2,1,$3,$4)`, foreignAssignment, created.AssessmentID, otherSchool, director)
	if err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,attempt_number,status,submitted_at) VALUES
	 ($1,$4,1,$5,$6,1,'submitted',now()),($2,$4,1,$5,$6,2,'submitted',now()),
	 ($3,$4,1,$5,$7,1,'submitted',now())`, attemptOld, attemptNew, attemptSchoolB, created.AssessmentID, learnerA, classAssignment, foreignAssignment)
	if err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed,finalized_at) VALUES
	 ($1,$4,1,$5,20,1,0,1,0,false,now()-interval '2 minutes'),
	 ($2,$4,1,$5,80,1,1,0,0,true,now()-interval '1 minute'),
	 ($3,$4,1,$5,5,1,0,1,0,false,now())`, attemptOld, attemptNew, attemptSchoolB, created.AssessmentID, learnerA)
	if err != nil {
		t.Fatal(err)
	}
	// A scoped started attempt counts once, never as a submitted result.
	const attemptStarted = "00000000-0000-0000-0000-000000001605"
	if _, err = tx.Exec(ctx, `INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,attempt_number,status)
	VALUES($1,$2,1,$3,$4,1,'in_progress')`, attemptStarted, created.AssessmentID, learnerB, classAssignment); err != nil {
		t.Fatal(err)
	}
	classReport, err := readDirectorAssessmentReport(ctx, tx, director, school, created.AssessmentID)
	if err != nil || classReport.Audience.Targeted != 2 || classReport.Participation.Completed != 1 || classReport.Participation.NotCompleted != 1 ||
		classReport.Scores.Average == nil || *classReport.Scores.Average != 80 || classReport.Scores.PassRate == nil || *classReport.Scores.PassRate != 100 ||
		classReport.Coverage.Complete || classReport.Participation.Started == nil || *classReport.Participation.Started != 2 {
		t.Fatalf("wrong scoped/latest class report: %+v error=%v", classReport, err)
	}
	// Persisted evidence keeps the released original taxonomy even though
	// today's question was moved to another path and subject.
	const measuredSkill = "00000000-0000-0000-0000-000000001701"
	if _, err = tx.Exec(ctx, `INSERT INTO skills(id,subject_id,code,name,kind,sort_order) VALUES($1,$2,'AS-PINNED','مهارة مثبتة','main',1)`, measuredSkill, subject); err != nil {
		t.Fatal(err)
	}
	for _, sample := range []struct {
		attempt string
		correct bool
	}{{attemptOld, false}, {attemptNew, true}, {attemptSchoolB, false}} {
		if _, err = tx.Exec(ctx, `WITH evidence AS (
		      INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at)
		      VALUES($1,'assessment',$2,$3,1,$4,1,$5,$6,true,$7,now()) RETURNING id
		    ) INSERT INTO mastery_evidence_skills(evidence_id,skill_id) SELECT id,$8 FROM evidence`, learnerA, sample.attempt, created.AssessmentID, goodQuestion, path, subject, sample.correct, measuredSkill); err != nil {
			t.Fatal(err)
		}
	}
	measured, err := readDirectorAssessmentReport(ctx, tx, director, school, created.AssessmentID)
	if err != nil || !measured.Coverage.Subjects.Complete || measured.Coverage.Subjects.WithEvidence != 1 || len(measured.Subjects) != 1 || len(measured.Skills) != 1 || len(measured.Sections) != 0 || len(measured.SubjectBreakdowns) != 1 {
		t.Fatalf("missing pinned measured subject/skill report: %+v %v", measured, err)
	}
	type measuredDimension struct {
		ID                                                                                   string
		TotalQuestions, Answered, CorrectAnswers, WrongAnswers, Unanswered, EvidenceAttempts int
		Accuracy                                                                             *float64
	}
	measureDimensions := func(value any) []measuredDimension {
		raw, e := json.Marshal(value)
		if e != nil {
			t.Fatal(e)
		}
		var out []measuredDimension
		if e = json.Unmarshal(raw, &out); e != nil {
			t.Fatal(e)
		}
		return out
	}
	for _, dimension := range []measuredDimension{measureDimensions(measured.Subjects)[0], measureDimensions(measured.Skills)[0]} {
		if dimension.TotalQuestions != 1 || dimension.Answered != 1 || dimension.CorrectAnswers != 1 || dimension.WrongAnswers != 0 || dimension.Unanswered != 0 || dimension.EvidenceAttempts != 1 || dimension.Accuracy == nil || *dimension.Accuracy != 100 {
			t.Fatalf("foreign or previous attempt inflated measured dimension: %+v", dimension)
		}
	}
	if measureDimensions(measured.Subjects)[0].ID != subject || measureDimensions(measured.Skills)[0].ID != measuredSkill {
		t.Fatalf("latest question taxonomy replaced saved evidence: %+v", measured)
	}
	// Teacher-authored assessments actually assigned to this school must
	// appear in school reports without importing another school's result.
	if _, err := tx.Exec(ctx, `UPDATE assessments SET owner_type='teacher',owner_user_id=$2,owner_school_id=NULL WHERE id=$1`, created.AssessmentID, director); err != nil {
		t.Fatal(err)
	}
	teacherReport, err := readDirectorAssessmentReport(ctx, tx, director, school, created.AssessmentID)
	if err != nil || teacherReport.Audience.Targeted != 2 || teacherReport.Participation.Completed != 1 || teacherReport.Scores.Average == nil || *teacherReport.Scores.Average != 80 {
		t.Fatalf("teacher assigned school report: %+v %v", teacherReport, err)
	}
	if _, err := tx.Exec(ctx, `UPDATE assessments SET owner_type='school',owner_user_id=NULL,owner_school_id=$2 WHERE id=$1`, created.AssessmentID, school); err != nil {
		t.Fatal(err)
	}

	wholeReport, err := readDirectorAssessmentReport(ctx, tx, director, school, schoolCreated.AssessmentID)
	if err != nil || wholeReport.Audience.Targeted != 3 || wholeReport.Participation.Completed != 0 || wholeReport.Scores.Average != nil {
		t.Fatalf("wrong whole-school report: %+v error=%v", wholeReport, err)
	}
	selectedReport, err := readDirectorAssessmentReport(ctx, tx, director, school, selectedCreated.AssessmentID)
	if err != nil || selectedReport.Audience.Targeted != 3 || selectedReport.Participation.Completed != 0 {
		t.Fatalf("selected classes and named learner union is wrong: %+v %v", selectedReport, err)
	}
	centralReport, err := readDirectorAssessmentReport(ctx, tx, director, school, centralCreated.AssessmentID)
	if err != nil || centralReport.Audience.Targeted != 3 || centralReport.Participation.Completed != 0 {
		t.Fatalf("central exam must target the union of two classes without inventing results: %+v error=%v", centralReport, err)
	}
	if _, err := readDirectorAssessmentReport(ctx, tx, director, otherSchool, created.AssessmentID); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("cross-school assessment disclosure: %v", err)
	}
	// SCHOOL-005C2: aggregate permissions do not authorize named student
	// outcomes. Both the detailed capability and intelligence module are needed.
	const learnerQueryLimit = 12
	query := org.DirectorAssessmentLearnerQuery{Page: 1, Limit: learnerQueryLimit, Status: "all"}
	if _, err := readDirectorAssessmentLearners(ctx, tx, director, school, created.AssessmentID, query); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("aggregate-only director saw learner identities: %v", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_membership_permissions(membership_id,permission)
	 SELECT id,'SCHOOL_REPORTS_DETAILED_VIEW' FROM school_memberships WHERE school_id=$1 AND user_id=$2 AND role='school_admin'`, school, director); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_contract_modules(contract_id,module_code,enabled)
	 SELECT id,'SCHOOL_INTELLIGENCE',true FROM school_contracts WHERE school_id=$1`, school); err != nil {
		t.Fatal(err)
	}
	list, err := readDirectorAssessmentLearners(ctx, tx, director, school, created.AssessmentID, query)
	if err != nil || list.Pagination.Total != 2 || len(list.Learners) != 2 || list.Learners[0].StudentID != learnerA || list.Learners[0].Result == nil || list.Learners[0].Result.ID != attemptNew || list.Learners[0].Result.Score != 80 || list.Learners[1].StudentID != learnerB || list.Learners[1].Result != nil {
		t.Fatalf("incorrect scoped/latest student roster: %+v err=%v", list, err)
	}
	centralRoster, err := readDirectorAssessmentLearners(ctx, tx, director, school, centralCreated.AssessmentID, query)
	if err != nil || centralRoster.Pagination.Total != 3 || len(centralRoster.Learners) != 3 {
		t.Fatalf("central multi-class roster lost a class or duplicated learners: %+v err=%v", centralRoster, err)
	}
	for _, tt := range []struct {
		status string
		total  int
	}{
		{"completed", 1}, {"not_completed", 1}, {"needs_support", 0},
	} {
		query.Status = tt.status
		filtered, err := readDirectorAssessmentLearners(ctx, tx, director, school, created.AssessmentID, query)
		if err != nil || filtered.Pagination.Total != tt.total || len(filtered.Learners) != tt.total {
			t.Fatalf("wrong %s filter: %+v %v", tt.status, filtered, err)
		}
	}
	query.Status = "all"
	query.Search = "متعلم ب"
	searched, err := readDirectorAssessmentLearners(ctx, tx, director, school, created.AssessmentID, query)
	if err != nil || searched.Pagination.Total != 1 || searched.Learners[0].StudentID != learnerB {
		t.Fatalf("wrong named search: %+v %v", searched, err)
	}
	query.Search = "%"
	if escaped, err := readDirectorAssessmentLearners(ctx, tx, director, school, created.AssessmentID, query); err != nil || escaped.Pagination.Total != 0 {
		t.Fatalf("wildcard injected into search: %+v %v", escaped, err)
	}
	query.Search = ""
	query.Limit = 1
	query.Page = 2
	second, err := readDirectorAssessmentLearners(ctx, tx, director, school, created.AssessmentID, query)
	if err != nil || second.Pagination.Total != 2 || second.Pagination.TotalPages != 2 || len(second.Learners) != 1 || second.Learners[0].StudentID != learnerB {
		t.Fatalf("broken bounded pagination: %+v %v", second, err)
	}
	query.Page = 1
	query.Limit = 12
	studentResult, err := readDirectorAssessmentLearnerResult(ctx, tx, director, school, created.AssessmentID, attemptNew)
	if err != nil || studentResult.Result.ID != attemptNew || studentResult.Result.StudentID != learnerA || studentResult.Result.Score != 80 || studentResult.Result.TotalQuestions != 1 || studentResult.Result.AttemptNumber != 2 {
		t.Fatalf("wrong persisted learner evidence: %+v %v", studentResult, err)
	}
	for _, attemptID := range []string{attemptSchoolB, "00000000-0000-0000-0000-000000001999"} {
		if _, err := readDirectorAssessmentLearnerResult(ctx, tx, director, school, created.AssessmentID, attemptID); !errors.Is(err, org.ErrNotFound) {
			t.Fatalf("unauthorized/absent learner detail %s disclosed: %v", attemptID, err)
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE assessment_results SET passed=false,score=45 WHERE attempt_id=$1::uuid`, attemptNew); err != nil {
		t.Fatal(err)
	}
	query.Status = "needs_support"
	support, err := readDirectorAssessmentLearners(ctx, tx, director, school, created.AssessmentID, query)
	if err != nil || support.Pagination.Total != 1 || support.Learners[0].Result == nil || support.Learners[0].Result.Score != 45 {
		t.Fatalf("support must use latest saved passing decision: %+v %v", support, err)
	}
	// SCH-01: Multi-subject mock exam with sections, null subject_id and null normal_mode.
	const secondSubject = "00000000-0000-0000-0000-000000001805"
	const secondMockQuestion = "00000000-0000-0000-0000-000000001905"
	if _, err := tx.Exec(ctx, `INSERT INTO subjects(id,path_id,code,name) VALUES ($1,$2,'ASSESS-S5','لفظي')`, secondSubject, path); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO questions(id,question_code,current_version,workflow_status,path_id,subject_id) VALUES ($1,'ASSESS-Q5',1,'approved',$2,$3)`, secondMockQuestion, path, secondSubject); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ($1,1,'mcq','سؤال لفظي',0)`, secondMockQuestion); err != nil {
		t.Fatal(err)
	}
	mockTarget := 85.0
	mockStrict := true
	secMinutes := 20
	mockInput := org.DirectorAssessmentCreate{
		Title:                 "اختبار محاكاة قدرات شاملة",
		TargetScope:           "school",
		PathID:                path,
		RequestKey:            "00000000-0000-0000-0000-000000001499",
		AssessmentKind:        "mock",
		MockCategory:          "qudrat",
		MockTargetScore:       &mockTarget,
		MockStrictSectionLock: &mockStrict,
		MockPresentationMode:  "qiyas_strict",
		Sections: []org.DirectorAssessmentSectionInput{
			{Title: "القسم الكمي", SubjectID: subject, TimeLimitMinutes: &secMinutes, Domain: "quantitative", QuestionIDs: []string{goodQuestion}},
			{Title: "القسم اللفظي", SubjectID: secondSubject, TimeLimitMinutes: &secMinutes, Domain: "verbal", QuestionIDs: []string{secondMockQuestion}},
		},
	}
	mockCreated, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, mockInput)
	if err != nil || mockCreated.AssessmentKind != "mock" {
		t.Fatalf("failed to create multi-subject mock exam: %+v err=%v", mockCreated, err)
	}
	mockRepeat, err := createDirectorAssessmentTx(ctx, tx, probe, director, school, mockInput)
	if err != nil || mockRepeat.AssessmentID != mockCreated.AssessmentID || mockRepeat.AssessmentKind != "mock" {
		t.Fatalf("mock exam idempotency replay lost AssessmentKind: %+v err=%v", mockRepeat, err)
	}
	mockDef, err := readDirectorAssessmentDefinition(ctx, tx, director, school, mockCreated.AssessmentID)
	if err != nil || mockDef.AssessmentKind != "mock" || mockDef.SubjectID != "" || len(mockDef.Sections) != 2 || len(mockDef.QuestionIDs) != 2 {
		t.Fatalf("mock definition mismatch: %+v err=%v", mockDef, err)
	}

	// Partial evidence for a two-subject mock: never assign absent evidence
	// to the first section/subject or invent accuracy for unmeasured items.
	var mockAssignment string
	if err = tx.QueryRow(ctx, `SELECT id::text FROM assessment_assignments WHERE assessment_id=$1::uuid`, mockCreated.AssessmentID).Scan(&mockAssignment); err != nil {
		t.Fatal(err)
	}
	const mockAttempt = "00000000-0000-0000-0000-000000001606"
	if _, err = tx.Exec(ctx, `INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,attempt_number,status,submitted_at)
	VALUES($1,$2,1,$3,$4,1,'submitted',now())`, mockAttempt, mockCreated.AssessmentID, learnerA, mockAssignment); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed)
	VALUES($1,$2,1,$3,50,2,1,0,1,false)`, mockAttempt, mockCreated.AssessmentID, learnerA); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at)
	VALUES($1,'assessment',$2,$3,1,$4,1,$5,$6,true,true,now())`, learnerA, mockAttempt, mockCreated.AssessmentID, goodQuestion, path, subject); err != nil {
		t.Fatal(err)
	}
	partial, err := readDirectorAssessmentReport(ctx, tx, director, school, mockCreated.AssessmentID)
	if err != nil || partial.Coverage.Subjects.Complete || partial.Coverage.Subjects.WithEvidence != 1 || len(partial.Subjects) != 1 || len(partial.Sections) != 1 {
		t.Fatalf("partial mock evidence fabricated completeness or subjects: %+v %v", partial, err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at)
	VALUES($1,'assessment',$2,$3,1,$4,1,$5,$6,false,false,now())`, learnerA, mockAttempt, mockCreated.AssessmentID, secondMockQuestion, path, secondSubject); err != nil {
		t.Fatal(err)
	}
	full, err := readDirectorAssessmentReport(ctx, tx, director, school, mockCreated.AssessmentID)
	if err != nil || !full.Coverage.Subjects.Complete || len(full.Subjects) != 2 || len(full.Sections) != 2 || len(full.SubjectBreakdowns) != 2 {
		t.Fatalf("complete mock subject/section evidence missing: %+v %v", full, err)
	}
	for _, dimension := range measureDimensions(full.Subjects) {
		if dimension.ID == secondSubject && (dimension.Answered != 0 || dimension.Unanswered != 1 || dimension.Accuracy != nil) {
			t.Fatalf("unanswered question is not a wrong answer or zero accuracy: %+v", dimension)
		}
	}

	// Transaction invariant: an audit write failure fails the create step and the
	// caller-owned transaction rolls back every partial row written by that attempt.
	failingProbe := &directorAssessmentAuditErrorProbe{}
	failingInput := valid
	failingInput.RequestKey = "00000000-0000-0000-0000-000000001450"
	if _, err := tx.Exec(ctx, `SAVEPOINT director_assessment_audit_failure`); err != nil {
		t.Fatal(err)
	}
	if _, err := createDirectorAssessmentTx(ctx, tx, failingProbe, director, school, failingInput); err == nil {
		t.Fatal("audit write failure must abort director assessment creation")
	}
	if failingProbe.calls != 1 {
		t.Fatalf("audit write failure must be attempted exactly once, got %d", failingProbe.calls)
	}
	if _, err := tx.Exec(ctx, `ROLLBACK TO SAVEPOINT director_assessment_audit_failure`); err != nil {
		t.Fatal(err)
	}
	var leakedRequests, leakedAssessments int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM school_assessment_create_requests WHERE school_id=$1::uuid AND request_key=$2::uuid`, school, failingInput.RequestKey).Scan(&leakedRequests); err != nil {
		t.Fatal(err)
	}
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM assessments WHERE assessment_code=$1`, fmt.Sprintf("SCH-%s-%s", school, failingInput.RequestKey)).Scan(&leakedAssessments); err != nil {
		t.Fatal(err)
	}
	if leakedRequests != 0 || leakedAssessments != 0 {
		t.Fatalf("failed create leaked partial rows: requests=%d assessments=%d", leakedRequests, leakedAssessments)
	}
	if _, err := tx.Exec(ctx, `RELEASE SAVEPOINT director_assessment_audit_failure`); err != nil {
		t.Fatal(err)
	}

	if _, err := tx.Exec(ctx, `UPDATE school_contract_modules SET enabled=false WHERE module_code='SCHOOL_INTELLIGENCE'`); err != nil {
		t.Fatal(err)
	}
	if _, err := readDirectorAssessmentLearners(ctx, tx, director, school, created.AssessmentID, query); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("revoked intelligence module exposed roster: %v", err)
	}
	if _, err := readDirectorAssessmentLearnerResult(ctx, tx, director, school, created.AssessmentID, attemptNew); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("revoked intelligence module exposed detail: %v", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE school_contract_modules SET enabled=false WHERE module_code='SCHOOL_ASSESSMENTS'`); err != nil {
		t.Fatal(err)
	}
	if _, err := readDirectorAssessmentEligibleStudents(ctx, tx, director, school, "", 1, 20); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("revoked assessments contract left candidate picker open: %v", err)
	}
	if _, err := readDirectorAssessmentReport(ctx, tx, director, school, created.AssessmentID); !errors.Is(err, org.ErrNotFound) {
		t.Fatalf("revoked contract still exposes results: %v", err)
	}
}
