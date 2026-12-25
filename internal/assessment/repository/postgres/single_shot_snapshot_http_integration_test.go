package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitypg "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

func TestSingleShotQuestionSnapshotHTTPPostgres(t *testing.T) {
	testSingleShotQuestionSnapshotHTTP(t)
}

func testSingleShotQuestionSnapshotHTTP(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	const questionID = "00000000-0000-0000-0000-000000000005"
	const assessmentID = "00000000-0000-0000-0000-000000000006"
	const password = "Local-fixture-Only-3472!"
	identityRepo := identitypg.New(db)
	auth := identityapp.NewService(identityRepo)
	hash, err := security.HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	student := func(label string) identityapp.AuthResult {
		t.Helper()
		email := label + "@example.invalid"
		if _, err := identityRepo.CreateUser(ctx, label, email, hash, identity.RoleStudent); err != nil {
			t.Fatal(err)
		}
		session, err := auth.Login(ctx, email, password)
		if err != nil {
			t.Fatal(err)
		}
		return session
	}
	oldLearner := student("single-shot-old")
	overrideLearner := student("single-shot-override")
	savedLearner := student("single-shot-saved")
	freshLearner := student("single-shot-fresh")
	matchedLearner := student("single-shot-matched")
	ambiguousLearner := student("single-shot-ambiguous")
	oneLiveLearner := student("single-shot-only-one-live")
	allExpiredLearner := student("single-shot-all-expired")
	explicitExpiredLearner := student("single-shot-explicit-expired")
	exec := func(statement string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, statement, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`
		INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','SS-P','Fixture path');
		INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','SS-S','Fixture subject');
		INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES
		 ('` + questionID + `','SS-Q','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','approved');
		INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
		 VALUES ('` + questionID + `',1,'mcq','question v1',0);
		INSERT INTO question_options(question_id,version,option_index,option_text) VALUES
		 ('` + questionID + `',1,0,'v1 correct'), ('` + questionID + `',1,1,'v1 incorrect');
		UPDATE questions SET published_version=1;
		INSERT INTO assessments(id,assessment_code,workflow_status) VALUES ('` + assessmentID + `','SS-ASSESS','approved');
		INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,show_answers,show_results_report)
		 VALUES ('` + assessmentID + `',1,'Fixture assessment','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','normal','exam',true,true);
		INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version)
		 VALUES ('` + assessmentID + `',1,'` + questionID + `',1);
	`)
	repo := New(db, operationspg.NewAuditWriter())
	if _, err = repo.SetPublication(ctx, oldLearner.User.ID, assessmentID, 1, true); err != nil {
		t.Fatal(err)
	}
	defs := assessmentapp.NewService(repo)
	attempts := assessmentapp.NewAttemptService(repo)
	router := chi.NewRouter()
	router.Mount("/api/v1/assessments", assessmenthttp.New(defs, auth, attempts))
	router.Mount("/api/v1/assessment-attempts", assessmenthttp.NewAttempts(attempts, auth))
	router.Mount("/api/v1/quizzes", assessmenthttp.NewQuizzes(nil, auth, attempts))
	call := func(t *testing.T, session identityapp.AuthResult, method, path string, input any, status int, output any) {
		t.Helper()
		body, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(method, path, bytes.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Authorization", "Bearer "+session.SessionToken)
		r.Header.Set("X-CSRF-Token", session.CSRFToken)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s %s: status %d, want %d: %s", method, path, w.Code, status, w.Body.String())
		}
		if output != nil {
			if err = json.Unmarshal(w.Body.Bytes(), output); err != nil {
				t.Fatal(err)
			}
		}
	}
	start := func(session identityapp.AuthResult, key string, version int) string {
		t.Helper()
		var body struct{ Attempt assessment.Attempt }
		call(t, session, http.MethodPost, "/api/v1/assessments/"+assessmentID+"/attempts", map[string]string{"startKey": key}, http.StatusCreated, &body)
		if len(body.Attempt.Questions) != 1 || body.Attempt.Questions[0].Version != version {
			t.Fatalf("start key %s got questions %+v, want v%d", key, body.Attempt.Questions, version)
		}
		return body.Attempt.ID
	}
	publishBankVersion := func(version, correct int) {
		t.Helper()
		exec(`INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id)
		 SELECT id,current_version,path_id,subject_id FROM questions WHERE id=$1::uuid`, questionID)
		exec(`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index)
		 VALUES ($1::uuid,$2,'mcq',$3,$4)`, questionID, version, fmt.Sprintf("question v%d", version), correct)
		exec(`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES
		 ($1::uuid,$2,0,'option zero'),($1::uuid,$2,1,'option one'),($1::uuid,$2,2,'option two')`, questionID, version)
		exec(`UPDATE questions SET current_version=$2,published_version=$2 WHERE id=$1::uuid`, questionID, version)
	}
	verifySubmission := func(t *testing.T, session identityapp.AuthResult, route, key, attemptID string, submitted map[string]int, version, selected int) {
		t.Helper()
		req := assessment.SingleShotSubmissionRequest{SubmissionKey: key, Answers: submitted}
		var result assessment.SingleShotQuizResultDTO
		call(t, session, http.MethodPost, route, req, http.StatusCreated, &result)
		if result.AttemptID == "" || attemptID != "" && result.AttemptID != attemptID || result.Score != 100 || result.CorrectAnswers != 1 || result.WrongAnswers != 0 || result.Unanswered != 0 {
			t.Fatalf("inconsistent single-shot result: %+v", result)
		}
		if len(result.QuestionReview) != 1 || result.QuestionReview[0].QuestionVersion != version || result.QuestionReview[0].Text != fmt.Sprintf("question v%d", version) || !result.QuestionReview[0].Correct {
			t.Fatalf("review does not use scored v%d: %+v", version, result.QuestionReview)
		}
		var gotVersion, gotOption int
		var scored bool
		if err := db.QueryRow(ctx, `SELECT question_version,selected_option_index,is_correct AND scored_at IS NOT NULL
		 FROM assessment_answers WHERE attempt_id=$1::uuid AND question_id=$2::uuid`, result.AttemptID, questionID).Scan(&gotVersion, &gotOption, &scored); err != nil {
			t.Fatal(err)
		}
		if gotVersion != version || gotOption != selected || !scored {
			t.Fatalf("stored v%d option=%d scored=%v, want v%d option=%d scored=true", gotVersion, gotOption, scored, version, selected)
		}
		if key == "" {
			return // Only keyed submissions promise idempotent replay.
		}
		var replay assessment.SingleShotQuizResultDTO
		call(t, session, http.MethodPost, route, req, http.StatusCreated, &replay)
		if replay.AttemptID != result.AttemptID || replay.Score != result.Score {
			t.Fatalf("single-shot retry changed the result: %+v", replay)
		}
	}

	assessmentRoute := "/api/v1/assessments/" + assessmentID + "/submit"
	quizRoute := "/api/v1/quizzes/SS-ASSESS/submit"
	v1 := start(oldLearner, "before-first-bank-edit", 1)
	matchedV1 := start(matchedLearner, "explicit-older-start-key", 1)
	ambiguousV1 := start(ambiguousLearner, "ambiguous-older-start-key", 1)
	oneLiveV1 := start(oneLiveLearner, "stale-before-bank-edit", 1)
	allExpiredV1 := start(allExpiredLearner, "all-expired-before-bank-edit", 1)
	explicitExpiredV1 := start(explicitExpiredLearner, "explicit-expired-key", 1)
	publishBankVersion(2, 1)
	matchedV2 := start(matchedLearner, "explicit-newer-start-key", 2)
	ambiguousV2 := start(ambiguousLearner, "ambiguous-newer-start-key", 2)
	oneLiveV2 := start(oneLiveLearner, "live-after-bank-edit", 2)
	allExpiredV2 := start(allExpiredLearner, "all-expired-after-bank-edit", 2)
	explicitExpiredV2 := start(explicitExpiredLearner, "explicit-expired-live-key", 2)
	makeStale := func(attemptID string) {
		exec(`UPDATE assessment_attempts SET started_at=now() - interval '1 hour', expires_at=now() - interval '1 minute'
		 WHERE id=$1::uuid AND status='in_progress'`, attemptID)
	}
	untouched := func(t *testing.T, attemptID string) {
		t.Helper()
		var open, hasAnswers, hasResult bool
		if err := db.QueryRow(ctx, `SELECT status='in_progress' AND submitted_at IS NULL AND submission_key IS NULL,
		 EXISTS(SELECT 1 FROM assessment_answers WHERE attempt_id=a.id),
		 EXISTS(SELECT 1 FROM assessment_results WHERE attempt_id=a.id)
		 FROM assessment_attempts a WHERE a.id=$1::uuid`, attemptID).Scan(&open, &hasAnswers, &hasResult); err != nil {
			t.Fatal(err)
		}
		if !open || hasAnswers || hasResult {
			t.Fatalf("unexpected mutation to attempt %s: open=%v answers=%v result=%v", attemptID, open, hasAnswers, hasResult)
		}
	}
	t.Run("exact start key completes the named older attempt", func(t *testing.T) {
		verifySubmission(t, matchedLearner, assessmentRoute, "explicit-older-start-key", matchedV1, map[string]int{questionID: 0}, 1, 0)
		untouched(t, matchedV2)
	})
	t.Run("ambiguous open attempts are not mutated", func(t *testing.T) {
		for _, key := range []string{"", "unmatched-submission-key"} {
			var result map[string]string
			call(t, ambiguousLearner, http.MethodPost, quizRoute, assessment.SingleShotSubmissionRequest{SubmissionKey: key, Answers: map[string]int{questionID: 0}}, http.StatusConflict, &result)
			if result["code"] != "assessment_attempt_selection_required" {
				t.Fatalf("expected an explicit attempt selection error: %+v", result)
			}
			untouched(t, ambiguousV1)
			untouched(t, ambiguousV2)
			var count int
			if err := db.QueryRow(ctx, `SELECT count(*) FROM assessment_attempts WHERE student_id=$1::uuid`, ambiguousLearner.User.ID).Scan(&count); err != nil || count != 2 {
				t.Fatalf("ambiguous request changed the number of attempts: count=%d err=%v", count, err)
			}
		}
	})
	assertExpired := func(t *testing.T, attemptID string) {
		t.Helper()
		var expired, hasAnswers, hasResult bool
		if err := db.QueryRow(ctx, `SELECT status='expired' AND submitted_at IS NULL AND submission_key IS NULL,
		 EXISTS(SELECT 1 FROM assessment_answers WHERE attempt_id=a.id),
		 EXISTS(SELECT 1 FROM assessment_results WHERE attempt_id=a.id)
		 FROM assessment_attempts a WHERE a.id=$1::uuid`, attemptID).Scan(&expired, &hasAnswers, &hasResult); err != nil || !expired || hasAnswers || hasResult {
			t.Fatalf("attempt %s: expired=%v answers=%v result=%v err=%v", attemptID, expired, hasAnswers, hasResult, err)
		}
	}
	t.Run("implicit submission ignores a timed-out sibling", func(t *testing.T) {
		makeStale(oneLiveV1)
		verifySubmission(t, oneLiveLearner, quizRoute, "", oneLiveV2, map[string]int{questionID: 1}, 2, 1)
		untouched(t, oneLiveV1)
	})
	t.Run("all timed-out attempts are expired without finalizing or creating", func(t *testing.T) {
		makeStale(allExpiredV1)
		makeStale(allExpiredV2)
		var result map[string]string
		call(t, allExpiredLearner, http.MethodPost, quizRoute, assessment.SingleShotSubmissionRequest{Answers: map[string]int{questionID: 1}}, http.StatusConflict, &result)
		if result["message"] != "Attempt expired" {
			t.Fatalf("expected expiry conflict: %+v", result)
		}
		assertExpired(t, allExpiredV1)
		assertExpired(t, allExpiredV2)
		var count int
		if err := db.QueryRow(ctx, `SELECT count(*) FROM assessment_attempts WHERE student_id=$1::uuid`, allExpiredLearner.User.ID).Scan(&count); err != nil || count != 2 {
			t.Fatalf("timed-out submission changed the number of attempts: count=%d err=%v", count, err)
		}
		verifySubmission(t, allExpiredLearner, quizRoute, "new-after-expiry-is-reported", "", map[string]int{questionID: 1}, 2, 1)
	})
	t.Run("exact timed-out key never selects a live sibling", func(t *testing.T) {
		makeStale(explicitExpiredV1)
		var result map[string]string
		call(t, explicitExpiredLearner, http.MethodPost, quizRoute, assessment.SingleShotSubmissionRequest{
			SubmissionKey: "explicit-expired-key", Answers: map[string]int{questionID: 1},
		}, http.StatusConflict, &result)
		if result["message"] != "Attempt expired" {
			t.Fatalf("expected expiry conflict: %+v", result)
		}
		assertExpired(t, explicitExpiredV1)
		untouched(t, explicitExpiredV2)
	})
	t.Run("an ineligible exact match never falls back", func(t *testing.T) {
		exec(`UPDATE assessment_attempts SET status='abandoned' WHERE id=$1::uuid`, ambiguousV1)
		call(t, ambiguousLearner, http.MethodPost, quizRoute, assessment.SingleShotSubmissionRequest{
			SubmissionKey: "ambiguous-older-start-key", Answers: map[string]int{questionID: 1},
		}, http.StatusConflict, nil)
		untouched(t, ambiguousV2)
	})
	verifySubmission(t, oldLearner, assessmentRoute, "complete-v1", v1, map[string]int{questionID: 0}, 1, 0)
	v2 := start(overrideLearner, "before-second-bank-edit", 2)
	savedV2 := start(savedLearner, "before-second-bank-edit-save", 2)
	call(t, savedLearner, http.MethodPut, "/api/v1/assessment-attempts/"+savedV2+"/answers/"+questionID, map[string]int{"selectedOptionIndex": 1}, http.StatusOK, nil)
	publishBankVersion(3, 2)
	t.Run("snapshotted answer sent again", func(t *testing.T) {
		verifySubmission(t, overrideLearner, quizRoute, "complete-v2-included", v2, map[string]int{questionID: 1}, 2, 1)
	})
	t.Run("previously saved snapshotted answer omitted", func(t *testing.T) {
		verifySubmission(t, savedLearner, assessmentRoute, "complete-v2-saved", savedV2, nil, 2, 1)
	})
	t.Run("fresh single shot snapshots latest approved version", func(t *testing.T) {
		verifySubmission(t, freshLearner, quizRoute, "create-v3-in-single-shot", "", map[string]int{questionID: 2}, 3, 2)
	})
}
