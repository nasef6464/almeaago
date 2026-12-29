package postgres

import (
	"testing"
	"time"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func TestGoalCoverageEvidencePostgres(t *testing.T) {
	f := newEvidenceFixture(t)
	for _, table := range []string{"assessments", "assessment_versions", "assessment_attempts"} {
		if _, err := f.db.Exec(f.ctx, "CREATE TABLE "+table+" (LIKE public."+table+" INCLUDING ALL)"); err != nil {
			t.Fatal(err)
		}
	}
	const school = "00000000-0000-0000-0000-000000000088"
	const practice = "00000000-0000-0000-0000-000000000089"
	_, err := f.db.Exec(f.ctx, `
		INSERT INTO assessments(id,assessment_code,owner_type,owner_school_id)
		VALUES ($1,'goal-exam','platform',NULL),($2,'goal-school','school',$2),
		       ($3,'goal-practice','platform',NULL)`, evidencePath, school, practice)
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.db.Exec(f.ctx, `
		INSERT INTO assessment_versions(assessment_id,version,title,path_id,assessment_kind,normal_mode,version_status,published_at)
		VALUES ($1,1,'Exam',$1,'normal','exam','published',$4),
		       ($2,1,'School',$1,'normal','exam','published',$4),
		       ($3,1,'Practice',$1,'normal','practice','published',$4)`,
		evidencePath, school, practice, f.now.AddDate(0, 0, -90))
	if err != nil {
		t.Fatal(err)
	}

	const ambiguous = "00000000-0000-0000-0000-000000000085"
	const stale = "00000000-0000-0000-0000-000000000086"
	const outside = "00000000-0000-0000-0000-000000000087"
	attemptNumber := 0
	record := func(event learning.SubmissionEvidence, status string) {
		attemptNumber++
		t.Helper()
		var submitted *time.Time
		if status == "submitted" {
			submitted = &event.OccurredAt
		}
		_, err := f.db.Exec(f.ctx, `
			INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,attempt_number,status,started_at,submitted_at)
			VALUES ($1,$2,1,$3,$7,$4,$5,$6)`,
			event.AttemptID, event.AssessmentID, event.StudentID, status, event.OccurredAt.Add(-time.Minute), submitted, attemptNumber)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.repo.ApplyAssessmentEvidence(f.ctx, event); err != nil {
			t.Fatal(err)
		}
	}

	fresh := f.assessment(evidenceStudent, 1, false)
	record(fresh, "submitted")
	repeat := f.assessment(evidenceStudent, 2, false)
	repeat.Questions[0].QuestionID = fresh.Questions[0].QuestionID
	record(repeat, "submitted")
	old := f.assessment(evidenceStudent, 3, true)
	old.OccurredAt = f.now.AddDate(0, 0, -31)
	record(old, "submitted")
	staleOnly := f.assessment(evidenceStudent, 4, true)
	staleOnly.OccurredAt = old.OccurredAt
	staleOnly.Questions[0].SkillIDs = []string{stale}
	record(staleOnly, "submitted")
	multiple := f.assessment(evidenceStudent, 5, true)
	multiple.Questions[0].SkillIDs = []string{ambiguous, outside}
	record(multiple, "submitted")
	unanswered := f.assessment(evidenceStudent, 6, true)
	unanswered.Questions[0].Answered = false
	record(unanswered, "submitted")
	record(f.assessment(evidenceOtherStudent, 7, true), "submitted")
	schoolEvidence := f.assessment(evidenceStudent, 8, true)
	schoolEvidence.AssessmentID = school
	record(schoolEvidence, "submitted")
	practiceEvidence := f.assessment(evidenceStudent, 9, true)
	practiceEvidence.AssessmentID = practice
	record(practiceEvidence, "submitted")
	record(f.assessment(evidenceStudent, 10, true), "in_progress")
	wrongPath := f.assessment(evidenceStudent, 11, true)
	wrongPath.PathID = outside
	record(wrongPath, "submitted")
	wrongSubject := f.assessment(evidenceStudent, 13, true)
	wrongSubject.SubjectID = outside
	record(wrongSubject, "submitted")
	future := f.assessment(evidenceStudent, 12, true)
	future.OccurredAt = f.now.Add(time.Second)
	record(future, "submitted")

	input := learning.GoalReadinessInput{
		StudentID: evidenceStudent, EvaluatedAt: f.now, DataRevision: "fixture-1",
		Policy: learning.GoalReadinessPolicy{Version: "test-1", MinimumEvidence: 2, MaxEvidenceAgeDays: 30},
		Goal: learning.GoalSkillSet{ID: "goal", Version: "v1", PathID: evidencePath, Skills: []learning.GoalSkill{
			{SubjectID: evidenceSubject, SkillID: evidenceSkill, Weight: 1},
			{SubjectID: evidenceSubject, SkillID: stale, Weight: 1},
			{SubjectID: evidenceSubject, SkillID: ambiguous, Weight: 1},
		}},
	}
	input.Evidence, err = f.repo.ReadGoalSkillEvidence(f.ctx, input)
	if err != nil {
		t.Fatal(err)
	}
	coverage, err := learning.EvaluateGoalReadiness(input)
	if err != nil {
		t.Fatal(err)
	}
	if coverage.Coverage != 0 || len(coverage.MissingSkills) != 3 {
		t.Fatalf("unexpected coverage: %+v", coverage)
	}
	for i, reason := range []string{"INSUFFICIENT_EVIDENCE", "STALE_EVIDENCE", "NOT_MEASURED"} {
		if coverage.MissingSkills[i].Reason != reason {
			t.Fatalf("want %s for target %d, got %+v", reason, i, coverage.MissingSkills[i])
		}
	}
	input.Policy.MinimumEvidence = 1
	coverage, err = learning.EvaluateGoalReadiness(input)
	if err != nil || coverage.CoveredSkills != 1 || coverage.Coverage != 1.0/3 {
		t.Fatalf("one target has eligible evidence: %+v, %v", coverage, err)
	}

	// Simulate historic evidence whose scope disagrees with the source version.
	for _, tc := range []struct {
		name, path, subject string
		want                int
	}{
		{"other path", outside, evidenceSubject, 0},
		{"other subject", evidencePath, outside, 0},
		{"matching subject", evidencePath, evidenceSubject, 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := f.db.Exec(f.ctx, "UPDATE assessment_versions SET path_id=$2, subject_id=$3 WHERE assessment_id=$1", evidencePath, tc.path, tc.subject); err != nil {
				t.Fatal(err)
			}
			rows, err := f.repo.ReadGoalSkillEvidence(f.ctx, input)
			if err != nil {
				t.Fatal(err)
			}
			if len(rows) != tc.want {
				t.Fatalf("got %d evidence summaries, want %d", len(rows), tc.want)
			}
		})
	}
}
