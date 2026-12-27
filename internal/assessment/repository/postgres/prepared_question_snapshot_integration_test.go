package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	learningpg "github.com/nasef6464/almeaago/internal/learning/repository/postgres"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestPublishedPreparedAssessmentQuestionSnapshotPostgres(t *testing.T) {
	testPublishedPreparedAssessmentQuestionSnapshot(t)
}

func testPublishedPreparedAssessmentQuestionSnapshot(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	const (
		student       = "00000000-0000-0000-0000-000000000001"
		path          = "00000000-0000-0000-0000-000000000003"
		subject       = "00000000-0000-0000-0000-000000000004"
		question      = "00000000-0000-0000-0000-000000000005"
		otherQuestion = "00000000-0000-0000-0000-000000000006"
		direct        = "00000000-0000-0000-0000-000000000007"
		placed        = "00000000-0000-0000-0000-000000000008"
		placement     = "00000000-0000-0000-0000-000000000009"
	)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`
		INSERT INTO users(id,email,name,password_hash) VALUES ('` + student + `','snapshot@example.invalid','Snapshot student','test');
		INSERT INTO paths(id,code,name) VALUES ('` + path + `','SNAP-P','Snapshot path');
		INSERT INTO subjects(id,path_id,code,name) VALUES ('` + subject + `','` + path + `','SNAP-S','Snapshot subject');
		INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES
		 ('` + question + `','SNAP-Q1','` + path + `','` + subject + `','approved'),
		 ('` + otherQuestion + `','SNAP-Q2','` + path + `','` + subject + `','approved');
		INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES
		 ('` + question + `',1,'mcq','original question',0,'original explanation'),
		 ('` + otherQuestion + `',1,'mcq','second question',0,'second explanation');
		INSERT INTO question_options(question_id,version,option_index,option_text)
		 SELECT id,1,0,'original answer' FROM questions UNION ALL
		 SELECT id,1,1,'original distractor' FROM questions;
		UPDATE questions SET published_version=1;
		INSERT INTO assessments(id,assessment_code,workflow_status) VALUES
		 ('` + direct + `','SNAP-DIRECT','approved'),('` + placed + `','SNAP-PLACED','approved');
		INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,max_attempts,randomize_questions,randomize_options,show_answers,show_explanations,show_results_report)
		 SELECT id,1,'Published fixed list','` + path + `','` + subject + `','normal','exam',10,true,true,true,true,true FROM assessments;
		INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order)
		 SELECT a.id,1,q.id,1,CASE WHEN q.id='` + question + `' THEN 0 ELSE 1 END FROM assessments a CROSS JOIN questions q;
	`)
	repo := New(db, operationspg.NewAuditWriter())
	for _, id := range []string{direct, placed} {
		if _, err := repo.SetPublication(ctx, student, id, 1, true); err != nil {
			t.Fatal(err)
		}
	}
	exec(`
		INSERT INTO assessment_learning_placements(id,assessment_id,assessment_version,slot,path_id,subject_id)
		 VALUES ('` + placement + `','` + placed + `',1,'tests','` + path + `','` + subject + `');
		INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode)
		 VALUES ('` + placed + `',2,'Unpublished authoring revision','` + path + `','` + subject + `','normal','exam');
		INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version)
		 VALUES ('` + placed + `',2,'` + otherQuestion + `',1);
		UPDATE assessments SET current_version=2 WHERE id='` + placed + `';
	`)
	start := func(placedAttempt bool, key string) assessment.Attempt {
		t.Helper()
		var attempt assessment.Attempt
		var err error
		if placedAttempt {
			attempt, err = repo.StartPlacement(ctx, student, placement, key)
		} else {
			attempt, err = repo.Start(ctx, student, direct, key)
		}
		if err != nil {
			t.Fatal(err)
		}
		return attempt
	}
	item := func(a assessment.Attempt, wantVersion int, wantText string) assessment.LearnerQuestion {
		t.Helper()
		if a.AssessmentVersion != 1 || a.Title != "Published fixed list" || len(a.Questions) != 2 || a.TotalQuestions != 2 {
			t.Fatalf("expected published assessment revision and fixed membership: %+v", a)
		}
		for _, q := range a.Questions {
			if q.ID == question {
				if q.Version != wantVersion || q.Text != wantText {
					t.Fatalf("attempt %s: got v%d %q, want v%d %q", a.ID, q.Version, q.Text, wantVersion, wantText)
				}
				return q
			}
		}
		t.Fatal("original question membership was lost")
		return assessment.LearnerQuestion{}
	}
	complete := func(a assessment.Attempt, version, option int, explanation, optionText string) {
		t.Helper()
		if _, err := repo.SaveAnswer(ctx, student, a.ID, question, assessment.AnswerWrite{SelectedOptionIndex: &option}); err != nil {
			t.Fatal(err)
		}
		got, err := repo.Submit(ctx, student, a.ID, "submit-"+a.ID)
		if err != nil || got.Score != 50 || got.CorrectAnswers != 1 || got.Unanswered != 1 {
			t.Fatalf("grading: %+v %v", got, err)
		}
		checkPreparedReview(t, repo, student, a.ID, question, version, option, explanation, optionText)
	}
	oldCompleted := start(false, "already-completed")
	complete(oldCompleted, 1, 0, "original explanation", "original answer")
	// A completed historical attempt can lack a card. A card from another learner
	// must not grant availability; only the current learner's canonical card does.
	otherStudent := "00000000-0000-0000-0000-000000000099"
	exec(`INSERT INTO users(id,email,name,password_hash) VALUES($1::uuid,'foreign-snapshot@example.invalid','Other','test')`, otherStudent)
	exec(`INSERT INTO review_cards(student_id,question_id,question_version,path_id,subject_id,saved_for_review) VALUES($1::uuid,$2::uuid,1,$3::uuid,$4::uuid,true)`, otherStudent, question, path, subject)
	checkCard := func(attempt string, available, saved bool) {
		t.Helper()
		detail, err := repo.GetResultDetail(ctx, student, attempt)
		if err != nil || detail.Result.Score != 50 || len(detail.Questions) != 2 {
			t.Fatalf("review projection: %+v %v", detail, err)
		}
		for _, q := range detail.Questions {
			if q.QuestionID == question && (q.CanSaveForReview != available || q.SavedForReview != saved) {
				t.Fatalf("wrong canonical saved state: %+v", q)
			}
			if q.QuestionID == otherQuestion && (q.CanSaveForReview || q.SavedForReview) {
				t.Fatalf("unexpected card: %+v", q)
			}
		}
	}
	checkCard(oldCompleted.ID, false, false)
	lr := learningpg.New(db)
	if err := lr.SetSavedReview(ctx, student, question, true); err == nil {
		t.Fatal("missing card was writable")
	}
	exec(`INSERT INTO review_cards(student_id,question_id,question_version,path_id,subject_id,has_mistake) VALUES($1::uuid,$2::uuid,1,$3::uuid,$4::uuid,true)`, student, question, path, subject)
	checkCard(oldCompleted.ID, true, false)
	if err := lr.SetSavedReview(ctx, student, question, true); err != nil {
		t.Fatal(err)
	}
	checkCard(oldCompleted.ID, true, true)
	list, err := repo.ListResults(ctx, student, 1, 20)
	if err != nil || len(list.Items) != 1 || !list.Items[0].AllowQuestionReview {
		t.Fatalf("history policy: %+v %v", list, err)
	}

	oldProgress := start(true, "same-placement-attempt")
	item(oldProgress, 1, "original question")
	// Model the normal question-bank append: freeze old taxonomy and keep the
	// old publication pointer until the replacement is approved.
	exec(`
		INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id)
		 VALUES ('` + question + `',1,'` + path + `','` + subject + `');
		INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation)
		 VALUES ('` + question + `',2,'mcq','revised question',2,'revised explanation');
		INSERT INTO question_options(question_id,version,option_index,option_text) VALUES
		 ('` + question + `',2,0,'revised distractor'),('` + question + `',2,1,'other distractor'),('` + question + `',2,2,'revised answer');
		UPDATE questions SET workflow_status='pending_review',current_version=2 WHERE id='` + question + `';
	`)
	item(start(false, "pending-edit"), 1, "original question")
	exec(`UPDATE questions SET workflow_status='approved',published_version=2 WHERE id=$1::uuid`, question)

	if got := start(true, "same-placement-attempt"); got.ID != oldProgress.ID || !reflect.DeepEqual(got.Questions, oldProgress.Questions) {
		t.Fatalf("replaying Start changed the old attempt, question order or option order: %+v", got)
	}
	newDirect := start(false, "after-publication")
	item(newDirect, 2, "revised question")
	newPlaced := start(true, "after-publication-placement")
	q := item(newPlaced, 2, "revised question")
	if len(q.Options) != 3 {
		t.Fatalf("replacement options not loaded: %+v", q.Options)
	}
	// A subsequent approval must not change attempts that already snapped v2.
	exec(`
		INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id)
		 VALUES ('` + question + `',2,'` + path + `','` + subject + `');
		INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
		 VALUES ('` + question + `',3,'mcq','third question version',1);
		INSERT INTO question_options(question_id,version,option_index,option_text) VALUES
		 ('` + question + `',3,0,'third distractor'),('` + question + `',3,1,'third answer');
		UPDATE questions SET current_version=3,published_version=3 WHERE id='` + question + `';
	`)
	item(start(false, "another-approval"), 3, "third question version")
	if got := start(false, "after-publication"); got.ID != newDirect.ID || !reflect.DeepEqual(got.Questions, newDirect.Questions) {
		t.Fatalf("v2 attempt changed after v3 approval: %+v", got)
	}
	if _, err := db.Exec(ctx, `INSERT INTO assessment_answers(attempt_id,assessment_id,assessment_version,question_id,question_version,selected_option_index)
	    VALUES($1::uuid,$2::uuid,1,$3::uuid,3,1)`, newPlaced.ID, placed, question); !errors.Is(mapError(err), assessment.ErrConflict) {
		t.Fatalf("answer from the wrong revision was not rejected: %v", err)
	}
	if _, err := repo.RecordQuestionTime(ctx, student, newPlaced.ID, question, 1); err != nil {
		t.Fatal(err)
	}
	complete(newPlaced, 2, 2, "revised explanation", "revised answer")
	complete(oldProgress, 1, 0, "original explanation", "original answer")
	checkCard(oldProgress.ID, true, true)
	if err := lr.SetSavedReview(ctx, student, question, false); err != nil {
		t.Fatal(err)
	}
	checkCard(oldCompleted.ID, true, false)
	checkCard(oldProgress.ID, true, false)

	checkPreparedReview(t, repo, student, oldCompleted.ID, question, 1, 0, "original explanation", "original answer")
	for _, tc := range []struct {
		a       assessment.Attempt
		version int
	}{{oldProgress, 1}, {newPlaced, 2}} {
		evidence, err := repo.LearningSubmissionEvidence(ctx, student, tc.a.ID)
		if err != nil {
			t.Fatal(err)
		}
		matched := false
		for _, q := range evidence.Questions {
			if q.QuestionID != question {
				continue
			}
			matched = true
			if q.QuestionVersion != tc.version || !q.Answered || !q.Correct {
				t.Fatalf("wrong evidence revision or scoring: %+v", q)
			}
		}
		if !matched {
			t.Fatalf("scored question missing from evidence: %+v", evidence)
		}
	}
	// If an inconsistent bank publication is missing its correct option, do not
	// start a partial attempt or reserve its attempt allowance.
	exec(`
		INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
		 VALUES ('` + otherQuestion + `',2,'mcq','unscorable replacement',0);
		UPDATE questions SET current_version=2,published_version=2 WHERE id='` + otherQuestion + `';
	`)
	if _, err := repo.Start(ctx, student, direct, "unscorable-edit"); !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("unscorable replacement start: %v", err)
	}
	var committed int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM assessment_attempts WHERE start_key='unscorable-edit'`).Scan(&committed); err != nil || committed != 0 {
		t.Fatalf("failed start reserved an attempt: count=%d err=%v", committed, err)
	}
	// Once a different assessment revision is published the old placement may
	// still resume its existing attempt, but cannot start a new one on v1.
	exec(`UPDATE assessments SET published_version=2 WHERE id=$1::uuid`, placed)
	if _, err := repo.StartPlacement(ctx, student, placement, "outdated-placement"); !errors.Is(err, assessment.ErrNotFound) {
		t.Fatalf("stale placement start: %v", err)
	}
}

func checkPreparedReview(t *testing.T, repo *Repository, student, attemptID, questionID string, version, option int, explanation, optionText string) {
	t.Helper()
	detail, err := repo.GetResultDetail(context.Background(), student, attemptID)
	if err != nil {
		t.Fatal(err)
	}
	for _, q := range detail.Questions {
		if q.QuestionID != questionID {
			continue
		}
		if q.QuestionVersion != version || q.CorrectOptionIndex == nil || *q.CorrectOptionIndex != option || q.Explanation != explanation || !q.Correct {
			t.Fatalf("wrong immutable review for %s: %+v", attemptID, q)
		}
		for _, opt := range q.Options {
			if opt.Index == option && opt.Text == optionText {
				return
			}
		}
		t.Fatalf("review missing original option content: %+v", q.Options)
	}
	t.Fatalf("review missing question: %+v", detail)
}

func preparedSnapshotTestDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable local PostgreSQL required")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(admin.Close)
	schema := fmt.Sprintf("prepared_snapshot_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec(ctx, "DROP SCHEMA "+quoted+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range files {
		sql, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(sql)); err != nil {
			t.Fatalf("migration %s: %v", filepath.Base(file), err)
		}
	}
	return db
}
