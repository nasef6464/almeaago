package postgres

import (
	"context"
	"errors"
	"reflect"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// Exercise the actual migrated PostgreSQL schema and pinned public-attempt
// transaction, including zero-point grades and idempotent finish/readback.
func TestPublicAttemptWeightedSubmissionPostgres(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	const heavy = "00000000-0000-0000-0000-000000000005"
	const light = "00000000-0000-0000-0000-000000000006"
	if _, err := db.Exec(ctx, `
 INSERT INTO users(id,email,name,password_hash) VALUES ('00000000-0000-0000-0000-000000000001','public-grade@example.invalid','Synthetic owner','test');
 INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','PUBLIC-P','Synthetic path');
 INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','PUBLIC-S','Synthetic subject');
 INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES
  ('`+heavy+`','PUBLIC-HEAVY','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','approved'),
  ('`+light+`','PUBLIC-LIGHT','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','approved');
 INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
 SELECT id,1,'mcq','Pinned original',0 FROM questions;
 INSERT INTO question_options(question_id,version,option_index,option_text)
 SELECT id,1,0,'original correct' FROM questions UNION ALL SELECT id,1,1,'original distractor' FROM questions;
 UPDATE questions SET published_version=1;
 INSERT INTO assessments(id,assessment_code,workflow_status) VALUES ('00000000-0000-0000-0000-000000000007','PUBLIC-GRADE','approved');
 INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,require_answer_before_next,passing_score,randomize_questions,randomize_options)
 SELECT '00000000-0000-0000-0000-000000000007',v,'Synthetic public exam','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','normal','exam',v=2,60,false,false FROM generate_series(1,2) v;
 INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order,points)
 SELECT '00000000-0000-0000-0000-000000000007',v,id,1,CASE WHEN id='`+heavy+`' THEN 0 ELSE 1 END,CASE WHEN id='`+heavy+`' THEN 3 ELSE 1 END FROM generate_series(1,2) v CROSS JOIN questions;
 UPDATE assessments SET current_version=2,published_version=2,is_published=true;
 INSERT INTO assessment_sessions(assessment_id,assessment_version,channel,session_code,status,created_by)
 SELECT '00000000-0000-0000-0000-000000000007',v,'barcode','public-grade-'||v,'active','00000000-0000-0000-0000-000000000001' FROM generate_series(1,2) v;
 -- A later bank version reverses the key; both sessions must grade v1.
 INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ('`+heavy+`',2,'mcq','Later revision',1);
 INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('`+heavy+`',2,0,'new distractor'),('`+heavy+`',2,1,'new correct');
 UPDATE questions SET current_version=2,published_version=2 WHERE id='`+heavy+`';
 `); err != nil {
		t.Fatal(err)
	}
	repo := New(db, nil)
	answer := func(q string, index int) assessment.PublicAnswerWrite {
		return assessment.PublicAnswerWrite{QuestionID: q, SelectedOptionIndex: &index}
	}
	for _, tc := range []struct {
		name                       string
		answers                    []assessment.PublicAnswerWrite
		score                      float64
		correct, wrong, unanswered int
	}{
		{"all_wrong", []assessment.PublicAnswerWrite{answer(heavy, 1), answer(light, 1)}, 0, 0, 2, 0},
		{"all_unanswered_empty", []assessment.PublicAnswerWrite{}, 0, 0, 0, 2},
		{"all_unanswered_explicit", []assessment.PublicAnswerWrite{{QuestionID: heavy}, {QuestionID: light}}, 0, 0, 0, 2},
		{"mixed_weighted", []assessment.PublicAnswerWrite{answer(heavy, 0), answer(light, 1)}, 75, 1, 1, 0},
		{"weighted_with_omission", []assessment.PublicAnswerWrite{answer(light, 0)}, 25, 1, 0, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			participant := "synthetic-participant-" + tc.name
			attempt, err := repo.StartPublic(ctx, "public-grade-1", participant, "start-key-"+tc.name)
			if err != nil {
				t.Fatal(err)
			}
			if attempt.AssessmentVersion != 1 || len(attempt.Questions) != 2 {
				t.Fatalf("unexpected attempt pin: %+v", attempt)
			}
			input := assessment.PublicSubmitInput{ParticipantKey: participant, PublicAttemptID: attempt.ID, SubmissionKey: "finish-key-" + tc.name, ParticipantName: "Synthetic student", TimeSpentSeconds: 12, Answers: tc.answers}
			got, err := repo.SubmitPublic(ctx, "public-grade-1", input)
			if err != nil {
				t.Fatalf("submit weighted public attempt: %v", err)
			}
			if !got.ResultVisible || got.Result == nil {
				t.Fatalf("missing visible result: %+v", got)
			}
			g := got.Result
			if g.Score != tc.score || g.TotalQuestions != 2 || g.CorrectAnswers != tc.correct || g.WrongAnswers != tc.wrong || g.Unanswered != tc.unanswered || g.Passed != (tc.score >= 60) || g.TimeSpentSeconds != 12 {
				t.Fatalf("unexpected score/counters: %+v", g)
			}
			duplicate, err := repo.SubmitPublic(ctx, "public-grade-1", input)
			if err != nil || !reflect.DeepEqual(got, duplicate) {
				t.Fatalf("idempotent result changed: %+v %v", duplicate, err)
			}
			input.SubmissionKey += "-different"
			if _, err = repo.SubmitPublic(ctx, "public-grade-1", input); !errors.Is(err, assessment.ErrAttemptSubmitted) {
				t.Fatalf("different finish key: %v", err)
			}
			var answers, pinned, results int
			if err = db.QueryRow(ctx, `SELECT (SELECT count(*) FROM assessment_public_answers WHERE public_attempt_id=$1::uuid), (SELECT count(*) FROM assessment_public_answers WHERE public_attempt_id=$1::uuid AND question_version=1), (SELECT count(*) FROM assessment_public_results WHERE public_attempt_id=$1::uuid AND assessment_version=1)`, attempt.ID).Scan(&answers, &pinned, &results); err != nil || answers != len(tc.answers) || pinned != answers || results != 1 {
				t.Fatalf("persisted answers/pins/results: %d/%d/%d %v", answers, pinned, results, err)
			}
		})
	}
	t.Run("required_answers_remain_required", func(t *testing.T) {
		participant := "synthetic-required-participant"
		attempt, err := repo.StartPublic(ctx, "public-grade-2", participant, "start-required-answers")
		if err != nil {
			t.Fatal(err)
		}
		input := assessment.PublicSubmitInput{ParticipantKey: participant, PublicAttemptID: attempt.ID, SubmissionKey: "finish-required-answers", ParticipantName: "Synthetic student", Answers: []assessment.PublicAnswerWrite{answer(heavy, 1)}}
		if _, err = repo.SubmitPublic(ctx, "public-grade-2", input); !errors.Is(err, assessment.ErrConflict) {
			t.Fatalf("required answers not enforced: %v", err)
		}
		var status string
		var answers, results int
		if err = db.QueryRow(ctx, `SELECT status,(SELECT count(*) FROM assessment_public_answers WHERE public_attempt_id=$1::uuid),(SELECT count(*) FROM assessment_public_results WHERE public_attempt_id=$1::uuid) FROM assessment_public_attempts WHERE id=$1::uuid`, attempt.ID).Scan(&status, &answers, &results); err != nil || status != "in_progress" || answers != 0 || results != 0 {
			t.Fatalf("rejected submission mutated attempt: %s %d/%d %v", status, answers, results, err)
		}
	})
}
