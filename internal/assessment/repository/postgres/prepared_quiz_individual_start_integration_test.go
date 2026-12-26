package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

// The normal learner Start must honor the explicit grant without changing ordinary direct access.
func TestIndividuallyGrantedPrivatePreparedQuizHTTPStart(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable local PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	admin, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := fmt.Sprintf("prepared_individual_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer admin.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(files)
	for _, file := range files {
		sql, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(sql)); e != nil {
			t.Fatalf("migration %s: %v", filepath.Base(file), e)
		}
	}
	_, err = db.Exec(ctx, `
INSERT INTO users(id,email,name,password_hash) VALUES
 ('00000000-0000-0000-0000-000000000001','prepared-owner@example.invalid','owner','test'),
 ('00000000-0000-0000-0000-000000000002','prepared-other@example.invalid','other','test');
INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','PREP-P','path');
INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','PREP-S','subject');
INSERT INTO questions(id,question_code,path_id,subject_id) VALUES ('00000000-0000-0000-0000-000000000005','PREP-Q','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES ('00000000-0000-0000-0000-000000000005',1,'mcq','question',0);
INSERT INTO question_options(question_id,version,option_index,option_text) VALUES ('00000000-0000-0000-0000-000000000005',1,0,'yes'),('00000000-0000-0000-0000-000000000005',1,1,'no');`)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, operationspg.NewAuditWriter())
	defs := assessmentapp.NewService(repo)
	attempts := assessmentapp.NewAttemptService(repo)
	owner := identity.User{ID: "00000000-0000-0000-0000-000000000001", Roles: []identity.Role{identity.RoleStudent}}
	administrator := identity.User{ID: owner.ID, Roles: []identity.Role{identity.RoleAdmin}}
	other := identity.User{ID: "00000000-0000-0000-0000-000000000002", Roles: []identity.Role{identity.RoleStudent}}
	call := func(handler http.Handler, path, body, csrf string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
		r.Header.Set("X-CSRF-Token", csrf)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	pathID := "00000000-0000-0000-0000-000000000003"
	subjectID := "00000000-0000-0000-0000-000000000004"
	quiz, err := defs.Create(ctx, administrator, assessment.Write{
		Code: "PREPARED-PRIVATE", OwnerType: assessment.OwnerPlatform, IsVisible: true,
		Version:   assessment.Version{Title: "Private quiz", PathID: pathID, SubjectID: subjectID, Kind: assessment.KindNormal, AccessType: assessment.AccessPrivate, NormalMode: assessment.ModeExam, MaxAttempts: 10, OptionLayout: "auto", Presentation: []byte(`{}`)},
		Questions: []assessment.QuestionPlacement{{QuestionID: "00000000-0000-0000-0000-000000000005", QuestionVersion: 1, Points: 1}},
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, status := range []assessment.WorkflowStatus{assessment.WorkflowPendingReview, assessment.WorkflowApproved} {
		quiz, err = defs.SetWorkflow(ctx, administrator, quiz.ID, quiz.Revision, status, "")
		if err != nil {
			t.Fatal(err)
		}
	}
	quiz, err = defs.SetPublication(ctx, administrator, quiz.ID, quiz.Revision, true)
	if err != nil {
		t.Fatal(err)
	}
	start := func(user identity.User, key, csrf string, want int) *httptest.ResponseRecorder {
		t.Helper()
		handler := assessmenthttp.New(defs, selfQuizTestAuth{user: user}, attempts)
		response := call(handler, "/"+quiz.ID+"/attempts", fmt.Sprintf(`{"startKey":%q}`, key), csrf)
		if response.Code != want {
			t.Fatalf("%s: got %d want %d: %s", key, response.Code, want, response.Body.String())
		}
		return response
	}
	stage := func(stage assessment.PreparedQuizStage, enable bool) {
		t.Helper()
		if err := repo.StagePreparedQuiz(ctx, administrator.ID, quiz.ID, stage); err != nil {
			t.Fatal(err)
		}
		if enable {
			if _, _, err := repo.SetPreparedQuizEnabled(ctx, administrator.ID, quiz.ID, true); err != nil {
				t.Fatal(err)
			}
		}
	}
	disable := func() {
		t.Helper()
		if _, _, err := repo.SetPreparedQuizEnabled(ctx, administrator.ID, quiz.ID, false); err != nil {
			t.Fatal(err)
		}
	}
	individual := assessment.PreparedQuizStage{Mode: "saher", AudienceType: "targeted", UserIDs: []string{owner.ID}}
	stage(individual, false)
	start(owner, "individual-draft", "test-csrf", 403)
	stage(assessment.PreparedQuizStage{Mode: "saher", AudienceType: "public"}, true)
	start(owner, "individual-public", "test-csrf", 403)
	disable()
	stage(individual, true)
	start(owner, "individual-csrf", "bad", 403)
	start(administrator, "individual-nonstudent", "test-csrf", 403)
	start(other, "individual-nontarget", "test-csrf", 403)
	if allowed, _, err := attempts.PreviewDirectAccess(ctx, owner.ID, quiz.ID); allowed || err != nil {
		t.Fatalf("private quiz preview changed: allowed=%t err=%v", allowed, err)
	}
	first := start(owner, "individual-success", "test-csrf", 201)
	var attempt struct {
		Attempt assessment.Attempt `json:"attempt"`
	}
	if err := json.Unmarshal(first.Body.Bytes(), &attempt); err != nil || len(attempt.Attempt.Questions) != 1 {
		t.Fatalf("private attempt did not project its question: %+v %v", attempt, err)
	}
	var studentID string
	if err := db.QueryRow(ctx, "SELECT student_id::text FROM assessment_attempts WHERE id=$1::uuid", attempt.Attempt.ID).Scan(&studentID); err != nil || studentID != owner.ID {
		t.Fatalf("private attempt was not bound to the target learner: %q %v", studentID, err)
	}
	placement, err := repo.CreatePlacement(ctx, administrator.ID, quiz.ID, assessment.PlacementWrite{Slot: assessment.PlacementTests, PathID: pathID, SubjectID: subjectID, AccessType: assessment.PlacementAccessInherit, IsVisible: false})
	if err != nil {
		t.Fatal(err)
	}
	start(owner, "individual-hidden-placement", "test-csrf", 403)
	if _, err := db.Exec(ctx, "DELETE FROM assessment_learning_placements WHERE id=$1::uuid", placement.ID); err != nil {
		t.Fatal(err)
	}
	disable()
	start(owner, "individual-disabled", "test-csrf", 403)
	var replay struct {
		Attempt assessment.Attempt `json:"attempt"`
	}
	if err := json.Unmarshal(start(owner, "individual-success", "test-csrf", 201).Body.Bytes(), &replay); err != nil || replay.Attempt.ID != attempt.Attempt.ID {
		t.Fatalf("same-learner retry did not return its original attempt: %+v %v", replay, err)
	}
}
