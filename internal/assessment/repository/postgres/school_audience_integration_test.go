package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Real migrations, transaction fixture: a school-wide director assessment
// must be visible AND startable only by an active student at that school.
func TestSchoolWideAssignmentLearnerAudiencePostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies public migrations")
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
	const schoolA = "00000000-0000-0000-0000-000000005001"
	const schoolB = "00000000-0000-0000-0000-000000005002"
	const actor = "00000000-0000-0000-0000-000000005003"
	const pupilA = "00000000-0000-0000-0000-000000005004"
	const pupilB = "00000000-0000-0000-0000-000000005005"
	const inactive = "00000000-0000-0000-0000-000000005006"
	const path = "00000000-0000-0000-0000-000000005007"
	const assessmentID = "00000000-0000-0000-0000-000000005008"
	const assignmentID = "00000000-0000-0000-0000-000000005009"
	statements := []string{
		`INSERT INTO users(id,email,name,password_hash) VALUES
		 ('` + actor + `','audience-director@ci.invalid','مدير','test'),
		 ('` + pupilA + `','audience-a@ci.invalid','طالب أ','test'),
		 ('` + pupilB + `','audience-b@ci.invalid','طالب ب','test'),
		 ('` + inactive + `','audience-inactive@ci.invalid','طالب معلق','test')`,
		`INSERT INTO schools(id,code,name) VALUES ('` + schoolA + `','AUDIENCE-A','مدرسة أ'),('` + schoolB + `','AUDIENCE-B','مدرسة ب')`,
		`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES
		 ('` + schoolA + `','` + pupilA + `','student','active'),
		 ('` + schoolB + `','` + pupilB + `','student','active'),
		 ('` + schoolA + `','` + inactive + `','student','suspended')`,
		`INSERT INTO paths(id,code,name) VALUES ('` + path + `','AUDIENCE-PATH','قدرات')`,
		`INSERT INTO assessments(id,assessment_code,owner_type,owner_school_id,workflow_status,current_version,published_version,is_published) VALUES
		 ('` + assessmentID + `','AUDIENCE-EXAM','school','` + schoolA + `','approved',1,1,true)`,
		`INSERT INTO assessment_versions(assessment_id,version,title,path_id,assessment_kind,normal_mode,version_status,published_at) VALUES
		 ('` + assessmentID + `',1,'اختبار المدرسة','` + path + `','normal','exam','published',now())`,
		`INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,created_by,targets_entire_school)
		 VALUES ('` + assignmentID + `','` + assessmentID + `',1,'` + schoolA + `','` + actor + `',true)`,
	}
	for _, sql := range statements {
		if _, err := tx.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := tx.Exec(ctx, `SET CONSTRAINTS ALL IMMEDIATE`); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		pupil   string
		allowed bool
	}{
		{pupilA, true}, {pupilB, false}, {inactive, false},
	} {
		items, _, err := listLearnerAssignmentsFrom(ctx, tx, tc.pupil, 1, 10)
		if err != nil {
			t.Fatal(err)
		}
		if (len(items) == 1) != tc.allowed {
			t.Fatalf("wrong visible audience for %s: %+v", tc.pupil, items)
		}
		_, _, _, _, err = loadStartAssignedTarget(ctx, tx, tc.pupil, assignmentID)
		if tc.allowed && err != nil {
			t.Fatalf("allowed school pupil cannot start: %v", err)
		}
		if !tc.allowed && !errors.Is(err, pgx.ErrNoRows) {
			t.Fatalf("unauthorized student could start: %v", err)
		}
	}
	// Public catalog visibility must not silently revoke a school-directed
	// assignment or broaden its audience to another school.
	if _, err := tx.Exec(ctx, `UPDATE paths SET presentation='{"isVisible":false}' WHERE id=$1::uuid`, path); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		pupil   string
		allowed bool
	}{{pupilA, true}, {pupilB, false}} {
		items, _, err := listLearnerAssignmentsFrom(ctx, tx, tc.pupil, 1, 10)
		if err != nil || (len(items) == 1) != tc.allowed {
			t.Fatalf("hidden public path changed assignment audience for %s: %+v %v", tc.pupil, items, err)
		}
		_, _, _, _, err = loadStartAssignedTarget(ctx, tx, tc.pupil, assignmentID)
		if tc.allowed && err != nil {
			t.Fatalf("hidden public path blocked assigned pupil: %v", err)
		}
		if !tc.allowed && !errors.Is(err, pgx.ErrNoRows) {
			t.Fatalf("hidden public path broadened audience: %v", err)
		}
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	assertAccess := func(want bool) {
		t.Helper()
		items, _, err := listLearnerAssignmentsFrom(ctx, tx, pupilA, 1, 10)
		if err != nil || (len(items) == 1) != want {
			t.Fatalf("school assignment visibility want=%v: %+v %v", want, items, err)
		}
		_, _, _, _, err = loadStartAssignedTarget(ctx, tx, pupilA, assignmentID)
		if want && err != nil || !want && !errors.Is(err, pgx.ErrNoRows) {
			t.Fatalf("school assignment start want=%v: %v", want, err)
		}
	}
	exec(`UPDATE assessment_assignments SET targets_entire_school=false WHERE id=$1::uuid`, assignmentID)
	exec(`INSERT INTO assessment_assignment_users(assignment_id,user_id) VALUES($1,$2)`, assignmentID, pupilA)
	assertAccess(true)
	exec(`UPDATE school_memberships SET status='suspended' WHERE school_id=$1 AND user_id=$2`, schoolA, pupilA)
	assertAccess(false)
	exec(`UPDATE school_memberships SET status='active' WHERE school_id=$1 AND user_id=$2`, schoolA, pupilA)
	exec(`DELETE FROM assessment_assignment_users WHERE assignment_id=$1`, assignmentID)
	const classID = "00000000-0000-0000-0000-000000005010"
	const contractID = "00000000-0000-0000-0000-000000005011"
	exec(`INSERT INTO classes(id,school_id,name,code,status) VALUES($1,$2,'فصل تجريبي','AUD-A','active')`, classID, schoolA)
	exec(`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1,$2,'active')`, classID, pupilA)
	exec(`INSERT INTO assessment_assignment_classes(assignment_id,class_id) VALUES($1,$2)`, assignmentID, classID)
	assertAccess(true)
	exec(`UPDATE classes SET status='archived' WHERE id=$1`, classID)
	assertAccess(false)
	exec(`UPDATE classes SET status='active' WHERE id=$1`, classID)
	exec(`INSERT INTO school_contracts(id,school_id,status) VALUES($1,$2,'active')`, contractID, schoolA)
	assertAccess(false)
	exec(`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1,'SCHOOL_ASSESSMENTS',true)`, contractID)
	assertAccess(true)
	exec(`UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1`, contractID)
	assertAccess(false)

	// Exact assignment result survives closure and cannot be replaced by
	// another assignment or a personal submission of the same assessment.
	exec(`UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1`, contractID)
	const assignmentB = "00000000-0000-0000-0000-000000005012"
	const attemptA = "00000000-0000-0000-0000-000000005013"
	const attemptPersonal = "00000000-0000-0000-0000-000000005014"
	exec(`INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,created_by,targets_entire_school) VALUES($1,$2,1,$3,$4,true)`, assignmentB, assessmentID, schoolA, actor)
	exec(`INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,assignment_id,attempt_number,status,submitted_at) VALUES($1,$2,1,$3,$4,1,'submitted',now()),($5,$2,1,$3,NULL,1,'submitted',now())`, attemptA, assessmentID, pupilA, assignmentID, attemptPersonal)
	exec(`INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed) VALUES($1,$2,1,$3,100,1,1,0,0,true),($4,$2,1,$3,0,1,0,1,0,false)`, attemptA, assessmentID, pupilA, attemptPersonal)
	exec(`UPDATE assessment_assignments SET status='closed' WHERE id=$1`, assignmentID)
	rows, _, err := listLearnerAssignmentsFrom(ctx, tx, pupilA, 1, 10)
	if err != nil || len(rows) != 2 {
		t.Fatalf("expected closed history and open assignment: %v %+v", err, rows)
	}
	for _, row := range rows {
		raw, _ := json.Marshal(row)
		var decoded struct {
			LatestResult *struct {
				AttemptID string   `json:"attemptId"`
				Score     *float64 `json:"score"`
			} `json:"latestResult"`
		}
		if err := json.Unmarshal(raw, &decoded); err != nil {
			t.Fatal(err)
		}
		if row.AssignmentID == assignmentID && (row.CanStart || row.CanResume || decoded.LatestResult == nil || decoded.LatestResult.AttemptID != attemptA || decoded.LatestResult.Score == nil || *decoded.LatestResult.Score != 100) {
			t.Fatalf("wrong exact historical result: %s", raw)
		}
		if row.AssignmentID == assignmentB && (!row.CanStart || decoded.LatestResult != nil) {
			t.Fatalf("open unrelated assignment must not inherit prior result: %s", raw)
		}
	}

}
