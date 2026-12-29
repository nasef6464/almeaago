package postgres

import (
	"context"
	"fmt"
	"github.com/jackc/pgx/v5/pgxpool"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"os"
	"testing"
	"time"
)

func TestIntelligenceOverviewDistinctSourceAndSuppressionPostgres(t *testing.T) {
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
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	path, subject, question, school, owner := "50000000-0000-4000-8000-000000000001", "50000000-0000-4000-8000-000000000002", "50000000-0000-4000-8000-000000000003", "50000000-0000-4000-8000-000000000004", "50000000-0000-4000-8000-000000000005"
	exam, exam2, assignment := "50000000-0000-4000-8000-000000000006", "50000000-0000-4000-8000-000000000007", "50000000-0000-4000-8000-000000000008"
	now := time.Now().UTC()
	when := now.Add(-2 * time.Hour)
	exec(`INSERT INTO paths(id,code,name) VALUES($1,'G4-IO-P','Path')`, path)
	exec(`INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'G4-IO-S','Subject')`, subject, path)
	exec(`INSERT INTO questions(id,question_code,workflow_status,path_id,subject_id) VALUES($1,'G4-IO-Q','approved',$2,$3)`, question, path, subject)
	exec(`INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES($1,1,'mcq','Question')`, question)
	exec(`INSERT INTO schools(id,code,name) VALUES($1,'G4-IO-SCH','School')`, school)
	exec(`INSERT INTO users(id,email,name,password_hash) VALUES($1,'g4-io-owner@fixture.invalid','Owner','synthetic')`, owner)
	for i, id := range []string{exam, exam2} {
		exec(`INSERT INTO assessments(id,assessment_code,workflow_status,published_version,is_published) VALUES($1,$2,'approved',1,true)`, id, fmt.Sprintf("G4-IO-EX-%d", i))
		exec(`INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at) VALUES($1,1,'Exam',$2,$3,'normal','exam','published',$4)`, id, path, subject, when.Add(-time.Hour))
	}
	exec(`INSERT INTO assessment_assignments(id,assessment_id,assessment_version,school_id,created_by) VALUES($1,$2,1,$3,$4)`, assignment, exam, school, owner)
	addAttempt := func(st, assessment string, number int, assignmentID *string, correct bool, at time.Time) {
		t.Helper()
		var aid string
		if err := tx.QueryRow(ctx, `INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,assignment_id,attempt_number,status,started_at,submitted_at) VALUES($1,1,$2,$3,$4,'submitted',$5,$6) RETURNING id::text`, assessment, st, assignmentID, number, at.Add(-time.Minute), at).Scan(&aid); err != nil {
			t.Fatal(err)
		}
		c, w := 0, 1
		if correct {
			c, w = 1, 0
		}
		exec(`INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed,finalized_at) VALUES($1,$2,1,$3,$4,1,$5,$6,0,$7,$8)`, aid, assessment, st, c*100, c, w, correct, at)
		exec(`INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at) VALUES($1,'assessment',$2,$3,1,$4,1,$5,$6,true,$7,$8)`, st, aid, assessment, question, path, subject, correct, at)
	}
	for i := 0; i < 10; i++ {
		student := fmt.Sprintf("50000000-0000-4000-8000-%012d", 100+i)
		exec(`INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'Student','synthetic')`, student, fmt.Sprintf("g4-io-%d@fixture.invalid", i))
		exec(`INSERT INTO user_roles(user_id,role) VALUES($1,'student')`, student)
		addAttempt(student, exam, 1, nil, i < 6, when)
		if i == 0 {
			addAttempt(student, exam, 2, nil, false, when.Add(time.Minute))
			addAttempt(student, exam2, 1, nil, false, when.Add(2*time.Minute))
			exec(`INSERT INTO school_memberships(school_id,user_id,role) VALUES($1,$2,'student')`, school, student)
			addAttempt(student, exam, 1, &assignment, true, when.Add(3*time.Minute))
		}
	}
	repo := &ReportRepository{db: tx}
	out, err := repo.IntelligenceOverview(ctx, reporting.IntelligenceQuery{PathID: path, SubjectID: subject, Days: 30, AsOf: now})
	if err != nil {
		t.Fatal(err)
	}
	if len(out.Sources) != 2 || out.TargetPopulationKnown || out.MinimumCohort != 10 {
		t.Fatalf("out %+v", out)
	}
	personal, schoolSource := out.Sources[0], out.Sources[1]
	if personal.Source != "platform_direct_exam" || personal.Suppressed || personal.MeasuredStudents == nil || *personal.MeasuredStudents != 10 || personal.DistinctResponses == nil || *personal.DistinctResponses != 10 || personal.CorrectResponses == nil || *personal.CorrectResponses != 6 || personal.RawAccuracy == nil || *personal.RawAccuracy != 60 {
		t.Fatalf("personal %+v", personal)
	}
	if schoolSource.Source != "school_assigned_exam" || !schoolSource.Suppressed || schoolSource.MeasuredStudents != nil || schoolSource.DistinctResponses != nil || schoolSource.CorrectResponses != nil || schoolSource.RawAccuracy != nil {
		t.Fatalf("small sample leaked %+v", schoolSource)
	}
	for _, days := range []int{30, 60, 90} {
		held, err := repo.IntelligenceOverview(ctx, reporting.IntelligenceQuery{PathID: path, SubjectID: subject, Days: days, AsOf: now, SuppressLearnerMetrics: true})
		if err != nil || len(held.Sources) != 2 {
			t.Fatalf("held overview: %+v %v", held, err)
		}
		for _, row := range held.Sources {
			if !row.Suppressed || row.MeasuredStudents != nil || row.DistinctResponses != nil || row.CorrectResponses != nil || row.RawAccuracy != nil {
				t.Fatalf("closed aggregate leaked %+v", row)
			}
		}
	}
	// Add distinct attributable evidence to qualify 10 measured learners for a
	// child skill; the parent must not be counted twice. One ambiguous item is
	// intentionally not allowed to contribute to either skill.
	parent, child, unrelated := "50000000-0000-4000-8000-000000000013", "50000000-0000-4000-8000-000000000014", "50000000-0000-4000-8000-000000000015"
	exec(`INSERT INTO skills(id,subject_id,code,name,kind) VALUES($1,$3,'G4-IO-M','Parent','main'),($2,$3,'G4-IO-U','Unrelated','main')`, parent, unrelated, subject)
	exec(`INSERT INTO skills(id,subject_id,parent_skill_id,code,name,kind) VALUES($1,$2,$3,'G4-IO-C','Child','sub')`, child, subject, parent)
	exec(`INSERT INTO mastery_evidence_skills(evidence_id,skill_id) SELECT me.id,x FROM mastery_evidence me JOIN assessment_attempts aa ON aa.id=me.source_attempt_id CROSS JOIN unnest(ARRAY[$1::uuid,$2::uuid]) x WHERE aa.assessment_id=$3 AND aa.assignment_id IS NULL AND aa.attempt_number=1`, parent, child, exam)
	for j := 0; j < 5; j++ {
		qid := fmt.Sprintf("50000000-0000-4000-8000-%012d", 200+j)
		exec(`INSERT INTO questions(id,question_code,workflow_status,path_id,subject_id) VALUES($1,$2,'approved',$3,$4)`, qid, fmt.Sprintf("G4-IO-ADD-%d", j), path, subject)
		exec(`INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES($1,1,'mcq','More question')`, qid)
		exec(`INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at) SELECT student_id,'assessment',source_attempt_id,assessment_id,assessment_version,$1,1,path_id,subject_id,true,is_correct,occurred_at FROM mastery_evidence WHERE question_id=$2 AND assessment_id=$3 AND EXISTS(SELECT 1 FROM assessment_attempts aa WHERE aa.id=source_attempt_id AND aa.assignment_id IS NULL AND aa.attempt_number=1)`, qid, question, exam)
		exec(`INSERT INTO mastery_evidence_skills(evidence_id,skill_id) SELECT me.id,x FROM mastery_evidence me CROSS JOIN unnest(ARRAY[$1::uuid,$2::uuid]) x WHERE me.question_id=$3`, parent, child, qid)
		if j == 4 {
			exec(`INSERT INTO mastery_evidence_skills(evidence_id,skill_id) SELECT id,$1 FROM mastery_evidence WHERE question_id=$2`, unrelated, qid)
		}
	}
	exec(`UPDATE assessment_results SET total_questions=6,correct_answers=correct_answers*6,wrong_answers=wrong_answers*6 WHERE assessment_id=$1 AND EXISTS(SELECT 1 FROM assessment_attempts aa WHERE aa.id=attempt_id AND aa.attempt_number=1 AND aa.assignment_id IS NULL)`, exam)
	sq := reporting.IntelligenceSkillsQuery{IntelligenceQuery: reporting.IntelligenceQuery{PathID: path, SubjectID: subject, Days: 30, AsOf: now}, Source: "platform_direct_exam", Page: 1, Limit: 3}
	skills, err := repo.IntelligenceSkills(ctx, sq)
	if err != nil || len(skills.Items) != 3 {
		t.Fatalf("skills %+v %v", skills, err)
	}
	heldSkillsQuery := sq
	heldSkillsQuery.SuppressLearnerMetrics = true
	heldSkills, err := repo.IntelligenceSkills(ctx, heldSkillsQuery)
	if err != nil || len(heldSkills.Items) != 3 {
		t.Fatalf("held skills %+v %v", heldSkills, err)
	}
	for _, row := range heldSkills.Items {
		if !row.Suppressed || row.QualifiedStudents != nil || row.UniqueResponses != nil || row.MeanObservedAccuracy != nil {
			t.Fatalf("held skill leaked %+v", row)
		}
	}
	top := skills.Items[0]
	if top.SkillID != child || top.Suppressed || top.QualifiedStudents == nil || *top.QualifiedStudents != 10 || top.UniqueResponses == nil || *top.UniqueResponses != 50 || top.MeanObservedAccuracy == nil || *top.MeanObservedAccuracy != 60 {
		t.Fatalf("child %+v", top)
	}
	for _, row := range skills.Items[1:] {
		if !row.Suppressed || row.QualifiedStudents != nil || row.UniqueResponses != nil || row.MeanObservedAccuracy != nil {
			t.Fatalf("unexpected parent or ambiguous attribution %+v", row)
		}
	}
	sq.Source = "school_assigned_exam"
	schoolSkills, err := repo.IntelligenceSkills(ctx, sq)
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range schoolSkills.Items {
		if !row.Suppressed || row.QualifiedStudents != nil {
			t.Fatalf("school small cohort exposed %+v", row)
		}
	}

	exec(`INSERT INTO content_trainer_subject_scopes(user_id,subject_id) VALUES($1,$2)`, owner, subject)
	rows, err := tx.Query(ctx, trainerScopedSkillSampleSQL, owner, reporting.EvidenceMinimumAnswers, reporting.IntelligenceMinimumCohort)
	if err != nil {
		t.Fatal(err)
	}
	var skillID, name string
	var evidenceCount, qualifiedCount int
	var avg float64
	if !rows.Next() {
		t.Fatal("missing scoped trainer aggregate")
	}
	if err := rows.Scan(&skillID, &name, &evidenceCount, &avg, &qualifiedCount); err != nil {
		t.Fatal(err)
	}
	if skillID != child || evidenceCount != 50 || avg != 60 || qualifiedCount != 10 {
		t.Fatalf("unexpected trainer aggregate %s %d %f %d", skillID, evidenceCount, avg, qualifiedCount)
	}
	if rows.Next() {
		t.Fatal("unexpected parent/school/ambiguous trainer aggregate")
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	rows.Close()
	rows, err = tx.Query(ctx, trainerScopedSkillSampleSQL, "50000000-0000-4000-8000-000000000100", reporting.EvidenceMinimumAnswers, reporting.IntelligenceMinimumCohort)
	if err != nil {
		t.Fatal(err)
	}
	if rows.Next() {
		t.Fatal("unassigned trainer saw other scope")
	}
	rows.Close()

}
