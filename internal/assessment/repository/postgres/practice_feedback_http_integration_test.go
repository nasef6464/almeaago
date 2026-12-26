package postgres

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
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

func TestPracticeFeedbackHTTPPostgres(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	const questionID = "00000000-0000-0000-0000-000000000005"
	const secondQuestionID = "00000000-0000-0000-0000-000000000007"
	const assessmentID = "00000000-0000-0000-0000-000000000006"
	password := rand.Text() + "aA!1"
	identityRepo := identitypg.New(db)
	auth := identityapp.NewService(identityRepo)
	hash, err := security.HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	login := func(label string, role identity.Role) identityapp.AuthResult {
		t.Helper()
		email := label + "@example.invalid"
		if _, err := identityRepo.CreateUser(ctx, label, email, hash, role); err != nil {
			t.Fatal(err)
		}
		session, err := auth.Login(ctx, email, password)
		if err != nil {
			t.Fatal(err)
		}
		return session
	}
	oldLearner := login("feedback-owner", identity.RoleStudent)
	otherLearner := login("feedback-other", identity.RoleStudent)
	admin := login("feedback-admin", identity.RoleAdmin)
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
		INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation)
		 VALUES ('` + questionID + `',1,'mcq','question v1',0,'SECRET_EXPLANATION');
		INSERT INTO question_options(question_id,version,option_index,option_text) VALUES
		 ('` + questionID + `',1,0,'v1 correct'), ('` + questionID + `',1,1,'v1 incorrect');
		INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status)
        VALUES ('` + secondQuestionID + `','SS-Q2','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','approved');
        INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation)
        VALUES ('` + secondQuestionID + `',1,'mcq','question 2',1,'UNANSWERED_EXPLANATION');
        INSERT INTO question_options(question_id,version,option_index,option_text) VALUES
        ('` + secondQuestionID + `',1,0,'option a'), ('` + secondQuestionID + `',1,1,'option b');
        UPDATE questions SET published_version=1;
		INSERT INTO assessments(id,assessment_code,workflow_status) VALUES ('` + assessmentID + `','SS-ASSESS','approved');
		INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,show_answers,show_results_report)
		 VALUES ('` + assessmentID + `',1,'Fixture assessment','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004','normal','practice',true,true);
		INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version)
		 VALUES ('` + assessmentID + `',1,'` + questionID + `',1), ('` + assessmentID + `',1,'` + secondQuestionID + `',1);
	`)
	exec("UPDATE assessment_versions SET practice_feedback_mode='after_answer'")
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
		if (method == http.MethodGet || method == http.MethodPut) && status == http.StatusOK && bytes.Contains(w.Body.Bytes(), []byte("UNANSWERED_EXPLANATION")) {
			t.Fatal("unsolved question explanation leaked")
		}
		if status == http.StatusForbidden && bytes.Contains(w.Body.Bytes(), []byte("SECRET_EXPLANATION")) {
			t.Fatal("other student's feedback leaked")
		}
		if output != nil {
			if err = json.Unmarshal(w.Body.Bytes(), output); err != nil {
				t.Fatal(err)
			}
		}
	}
	var startBody struct {
		Attempt struct {
			ID                   string
			PracticeFeedbackMode string
			Answers              []map[string]any
		}
	}
	call(t, oldLearner, http.MethodPost, "/api/v1/assessments/"+assessmentID+"/attempts", map[string]string{"startKey": "feedback-start"}, http.StatusCreated, &startBody)
	if startBody.Attempt.PracticeFeedbackMode != "after_answer" || len(startBody.Attempt.Answers) != 0 {
		t.Fatalf("unexpected start %+v", startBody)
	}
	attemptURL := "/api/v1/assessment-attempts/" + startBody.Attempt.ID
	answerURL := attemptURL + "/answers/" + questionID
	call(t, otherLearner, http.MethodGet, attemptURL, nil, http.StatusForbidden, nil)
	call(t, oldLearner, http.MethodPut, answerURL, map[string]int{"selectedOptionIndex": 1}, http.StatusOK, &startBody)
	checkFeedback := func() {
		t.Helper()
		if len(startBody.Attempt.Answers) != 1 {
			t.Fatalf("missing answer %+v", startBody)
		}
		ans := startBody.Attempt.Answers[0]
		f, ok := ans["feedback"].(map[string]any)
		if !ok || ans["answerLocked"] != true || f["isCorrect"] != false || f["correctOptionIndex"] != float64(0) || f["explanation"] != "SECRET_EXPLANATION" {
			t.Fatalf("missing committed feedback: %+v", ans)
		}
	}
	checkFeedback()
	call(t, otherLearner, http.MethodGet, attemptURL, nil, http.StatusForbidden, nil)
	call(t, otherLearner, http.MethodPut, answerURL, map[string]int{"selectedOptionIndex": 1}, http.StatusNotFound, nil)
	// The live bank can publish newer revisions; the attempt remains on the pinned one.
	exec(`INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id)
        SELECT id,current_version,path_id,subject_id FROM questions WHERE id=$1::uuid`, questionID)
	exec(`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation)
        VALUES ($1::uuid,2,'mcq','question v2',1,'NEW_VERSION_EXPLANATION')`, questionID)
	exec(`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES
        ($1::uuid,2,0,'option a'),($1::uuid,2,1,'option b')`, questionID)
	exec(`UPDATE questions SET current_version=2,published_version=2 WHERE id=$1::uuid`, questionID)
	call(t, oldLearner, http.MethodPut, answerURL, map[string]int{"selectedOptionIndex": 0}, http.StatusConflict, nil)
	call(t, oldLearner, http.MethodPut, answerURL, map[string]any{"selectedOptionIndex": nil}, http.StatusConflict, nil)
	call(t, oldLearner, http.MethodPut, answerURL, map[string]any{"selectedOptionIndex": 1, "markedForReview": true}, http.StatusOK, &startBody)
	checkFeedback()
	call(t, oldLearner, http.MethodGet, attemptURL, nil, http.StatusOK, &startBody)
	checkFeedback()
	call(t, oldLearner, http.MethodPost, "/api/v1/assessments/"+assessmentID+"/submit", assessment.SingleShotSubmissionRequest{SubmissionKey: "feedback-start", Answers: map[string]int{questionID: 0}}, http.StatusConflict, nil)
	var result struct{ Result assessment.Result }
	call(t, oldLearner, http.MethodPost, attemptURL+"/submit", map[string]string{"submissionKey": "feedback-finish"}, http.StatusOK, &result)
	if result.Result.CorrectAnswers != 0 || result.Result.WrongAnswers != 1 || result.Result.Unanswered != 1 {
		t.Fatalf("first answer not scored: %+v", result)
	}

	t.Run("version setting and hidden feedback flags", func(t *testing.T) {
		makeWrite := func(code string, mode assessment.NormalMode, feedback assessment.PracticeFeedbackMode, showAnswers, showExplanations bool) assessment.Write {
			return assessment.Write{Code: code, OwnerType: assessment.OwnerPlatform, IsVisible: true,
				Version:   assessment.Version{Title: code, PathID: "00000000-0000-0000-0000-000000000003", SubjectID: "00000000-0000-0000-0000-000000000004", Kind: assessment.KindNormal, NormalMode: mode, AccessType: assessment.AccessFree, MaxAttempts: 3, ShowAnswers: showAnswers, ShowExplanations: showExplanations, ShowResultsReport: true, PracticeFeedbackMode: feedback, OptionLayout: "auto", Presentation: json.RawMessage("{}")},
				Questions: []assessment.QuestionPlacement{{QuestionID: questionID, QuestionVersion: 2, Points: 1}}}
		}
		var wrapper struct{ Assessment assessment.Assessment }
		call(t, admin, http.MethodPost, "/api/v1/assessments/", makeWrite("INVALID", assessment.ModeExam, assessment.PracticeFeedbackAfterAnswer, true, true), http.StatusBadRequest, nil)
		call(t, admin, http.MethodPost, "/api/v1/assessments/", makeWrite("INVALID2", assessment.ModePractice, "unknown", true, true), http.StatusBadRequest, nil)
		mock := makeWrite("mock-invalid", "", assessment.PracticeFeedbackAfterAnswer, true, true)
		mock.Version.Kind = assessment.KindMock
		mock.Version.MockCategory = "qudrat"
		target := 90.0
		strict := false
		mock.Version.MockTargetScore = &target
		mock.Version.MockStrictSectionLock = &strict
		mock.Version.MockPresentationMode = "flexible"
		call(t, admin, http.MethodPost, "/api/v1/assessments/", mock, http.StatusBadRequest, nil)
		mock.Code = "mock-old"
		mock.Version.PracticeFeedbackMode = ""
		sid := "00000000-0000-0000-0000-000000000111"
		mock.Sections = []assessment.Section{{ID: sid, Title: "section", SubjectID: "00000000-0000-0000-0000-000000000004", Domain: "quantitative"}}
		mock.Questions[0].SectionID = sid
		call(t, admin, http.MethodPost, "/api/v1/assessments/", mock, http.StatusCreated, &wrapper)
		mockID := wrapper.Assessment.ID
		exec(`UPDATE assessments SET workflow_status='approved' WHERE id=$1::uuid`, mockID)
		if _, err := repo.SetPublication(ctx, admin.User.ID, mockID, wrapper.Assessment.Revision, true); err != nil {
			t.Fatal(err)
		}
		var mockBody struct {
			Attempt struct {
				ID                   string
				PracticeFeedbackMode string
				Answers              []map[string]any
			}
		}
		call(t, otherLearner, http.MethodPost, "/api/v1/assessments/"+mockID+"/attempts", map[string]string{"startKey": "mock-feedback"}, http.StatusCreated, &mockBody)
		route := "/api/v1/assessment-attempts/" + mockBody.Attempt.ID + "/answers/" + questionID
		call(t, otherLearner, http.MethodPut, route, map[string]int{"selectedOptionIndex": 0}, http.StatusOK, &mockBody)
		if len(mockBody.Attempt.Answers) != 1 || mockBody.Attempt.Answers[0]["feedback"] != nil || mockBody.Attempt.Answers[0]["answerLocked"] != nil || mockBody.Attempt.PracticeFeedbackMode != "after_submission" {
			t.Fatalf("mock leaked feedback: %+v", mockBody)
		}
		call(t, otherLearner, http.MethodPut, route, map[string]int{"selectedOptionIndex": 1}, http.StatusOK, nil)

		for _, tc := range []struct {
			code                          string
			normal                        assessment.NormalMode
			mode                          assessment.PracticeFeedbackMode
			showAnswers, showExplanations bool
			lock                          bool
		}{
			{"old-practice", assessment.ModePractice, "", true, true, false},
			{"normal-exam", assessment.ModeExam, "", true, true, false},
			{"flags-off", assessment.ModePractice, assessment.PracticeFeedbackAfterAnswer, false, false, true},
			{"key-only", assessment.ModePractice, assessment.PracticeFeedbackAfterAnswer, true, false, true},
			{"explanation-only", assessment.ModePractice, assessment.PracticeFeedbackAfterAnswer, false, true, true},
		} {
			t.Run(tc.code, func(t *testing.T) {
				call(t, admin, http.MethodPost, "/api/v1/assessments/", makeWrite(tc.code, tc.normal, tc.mode, tc.showAnswers, tc.showExplanations), http.StatusCreated, &wrapper)
				wantMode := tc.mode
				if wantMode == "" {
					wantMode = assessment.PracticeFeedbackAfterSubmission
				}
				if wrapper.Assessment.Version.PracticeFeedbackMode != wantMode {
					t.Fatalf("staff mode: %v", wrapper.Assessment.Version.PracticeFeedbackMode)
				}
				id := wrapper.Assessment.ID
				// Fixture publication; the staff create/get path above is real HTTP.
				exec(`UPDATE assessments SET workflow_status='approved' WHERE id=$1::uuid`, id)
				if _, err := repo.SetPublication(ctx, admin.User.ID, id, wrapper.Assessment.Revision, true); err != nil {
					t.Fatal(err)
				}
				var b struct {
					Attempt struct {
						ID                   string
						PracticeFeedbackMode string
						Answers              []map[string]any
					}
				}
				call(t, otherLearner, http.MethodPost, "/api/v1/assessments/"+id+"/attempts", map[string]string{"startKey": tc.code}, http.StatusCreated, &b)
				if b.Attempt.PracticeFeedbackMode != string(wantMode) {
					t.Fatalf("learner got mode %s", b.Attempt.PracticeFeedbackMode)
				}
				route := "/api/v1/assessment-attempts/" + b.Attempt.ID + "/answers/" + questionID
				call(t, otherLearner, http.MethodPut, route, map[string]int{"selectedOptionIndex": 0}, http.StatusOK, &b)
				if len(b.Attempt.Answers) != 1 {
					t.Fatalf("answer count: %+v", b)
				}
				ans := b.Attempt.Answers[0]
				if (ans["answerLocked"] == true) != tc.lock {
					t.Fatalf("lock: %+v", ans)
				}
				feedback, _ := ans["feedback"].(map[string]any)
				if (feedback["correctOptionIndex"] != nil) != (tc.lock && tc.showAnswers) || (feedback["isCorrect"] != nil) != (tc.lock && tc.showAnswers) || (feedback["explanation"] != nil) != (tc.lock && tc.showExplanations) {
					t.Fatalf("feedback policy: %+v", ans)
				}
				status := http.StatusOK
				if tc.lock {
					status = http.StatusConflict
				}
				call(t, otherLearner, http.MethodPut, route, map[string]int{"selectedOptionIndex": 1}, status, nil)
			})
		}
	})

	// A down migration cannot remove lock/scoring policy from persisted rows.
	down, err := os.ReadFile("../../../../migrations/000100_practice_feedback_mode.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	conn, err := db.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	if _, err = conn.Exec(ctx, string(down)); err == nil {
		t.Fatal("discarded configured practice policy")
	}
	if _, err = conn.Exec(ctx, "ROLLBACK"); err != nil {
		t.Fatal(err)
	}
	var mode string
	if err = conn.QueryRow(ctx, `SELECT practice_feedback_mode FROM assessment_versions WHERE assessment_id=$1::uuid`, assessmentID).Scan(&mode); err != nil || mode != "after_answer" {
		t.Fatalf("policy lost on rejected rollback: %q %v", mode, err)
	}
}
