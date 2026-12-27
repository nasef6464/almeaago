package postgres

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitypg "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	media "github.com/nasef6464/almeaago/internal/media/domain"
	mediapg "github.com/nasef6464/almeaago/internal/media/repository/postgres"
	mediahttp "github.com/nasef6464/almeaago/internal/media/transport/http"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/security"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	questionpg "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	questionhttp "github.com/nasef6464/almeaago/internal/questionbank/transport/http"
)

// Only object storage is substituted. Auth, private media, question bank and
// attempt pinning run through the same services and persistence as the application.
type stemFixtureStorage map[string][]byte

func (stemFixtureStorage) Available() bool         { return true }
func (stemFixtureStorage) PublicURL(string) string { return "" }
func (stemFixtureStorage) PresignPut(string, string, string, time.Duration) (media.UploadTarget, error) {
	return media.UploadTarget{}, media.ErrUnavailable
}
func (stemFixtureStorage) Head(context.Context, string) (media.ObjectInfo, error) {
	return media.ObjectInfo{}, media.ErrUnavailable
}
func (s stemFixtureStorage) PutDraftFigureOnce(_ context.Context, key string, data []byte) error {
	if _, ok := s[key]; ok {
		return media.ErrConflict
	}
	s[key] = bytes.Clone(data)
	return nil
}
func (s stemFixtureStorage) ReadDraftFigure(_ context.Context, key string, limit int64) ([]byte, error) {
	if data := s[key]; len(data) > 0 && int64(len(data)) <= limit {
		return bytes.Clone(data), nil
	}
	return nil, media.ErrNotFound
}

func TestStemReplacementKeepsAttemptPinnedThroughHTTPPostgres(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	identityRepo := identitypg.New(db)
	auth := identityapp.NewService(identityRepo)
	const password = "Synthetic-fixture-only-8941!"
	hash, err := security.HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	login := func(name string, role identity.Role) identityapp.AuthResult {
		t.Helper()
		email := name + "@example.invalid"
		if _, err := identityRepo.CreateUser(ctx, name, email, hash, role); err != nil {
			t.Fatal(err)
		}
		session, err := auth.Login(ctx, email, password)
		if err != nil {
			t.Fatal(err)
		}
		return session
	}
	admin, learner := login("stem-admin", identity.RoleAdmin), login("stem-learner", identity.RoleStudent)
	audit := operationspg.NewAuditWriter()
	bank := questionpg.New(db, audit)
	attempts := New(db, audit)
	router := chi.NewRouter()
	router.Mount("/api/v1/questions", questionhttp.New(questionapp.NewService(bank), auth))
	router.Mount("/api/v1/media", mediahttp.New(mediaapp.NewService(mediapg.New(db, audit), stemFixtureStorage{}, 1024, time.Minute), auth))
	call := func(session identityapp.AuthResult, method, path string, data []byte, contentType, digest string, status int, output any) []byte {
		t.Helper()
		req := httptest.NewRequest(method, path, bytes.NewReader(data))
		req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: session.SessionToken})
		req.Header.Set("X-CSRF-Token", session.CSRFToken)
		req.Header.Set("Content-Type", contentType)
		req.Header.Set("X-Content-SHA256", digest)
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		if res.Code != status {
			t.Fatalf("%s %s = %d, want %d: %s", method, path, res.Code, status, res.Body.String())
		}
		if output != nil {
			if err := json.Unmarshal(res.Body.Bytes(), output); err != nil {
				t.Fatal(err)
			}
		}
		return res.Body.Bytes()
	}
	encode := func(v any) []byte {
		t.Helper()
		data, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	const (
		path         = "00000000-0000-0000-0000-000000000011"
		subject      = "00000000-0000-0000-0000-000000000012"
		skill        = "00000000-0000-0000-0000-000000000013"
		old          = "00000000-0000-0000-0000-000000000014"
		choice       = "00000000-0000-0000-0000-000000000015"
		assessmentID = "00000000-0000-0000-0000-000000000016"
		oldURL       = "https://example.invalid/old-stem.webp"
	)
	exec(`INSERT INTO paths(id,code,name) VALUES ($1,'STEM-P','Stem path')`, path)
	exec(`INSERT INTO subjects(id,path_id,code,name) VALUES ($1,$2,'STEM-S','Physics')`, subject, path)
	exec(`INSERT INTO skills(id,subject_id,code,name,kind) VALUES ($1,$2,'STEM-K','Skill','main')`, skill, subject)
	exec(`INSERT INTO assets(id, object_key, public_url, mime_type, size_bytes, status) VALUES
	 ($1,'fixture/old-stem.webp',$3,'image/webp',12,'active'),
	 ($2,'fixture/choice.webp','https://example.invalid/choice.webp','image/webp',12,'active')`, old, choice, oldURL)
	key, year := 4, 2026
	baseline := questionapp.VersionInput{
		PathID: path, SubjectID: subject, QuestionType: question.QuestionMCQ, TextContent: "original stem", ImageAssetID: old,
		ImageAlt: "figure description", CorrectOptionIndex: &key, Explanation: "original explanation", Hint: "original hint",
		SolvingStrategy: "original strategy", VideoURL: "https://example.invalid/video", Difficulty: "medium", ExamType: "final", Source: "fixture", SourceYear: &year,
		SourceMeta: json.RawMessage(`{"learnerPresentation":{"optionLabelStyle":"latin"},"sourcePage":42}`),
		AIContext:  json.RawMessage(`{"context":"keep this"}`), VoiceExplanation: json.RawMessage(`{"track":"keep voice"}`),
		Options:    []questionapp.OptionInput{{Text: "one"}, {Text: "two"}, {Text: "three"}, {Text: "four"}, {Text: "five", AssetID: choice}},
		SkillLinks: []questionapp.SkillLinkInput{{SkillID: skill, RelationType: question.RelationMain}},
	}
	var created struct{ Question struct{ ID string } }
	call(admin, "POST", "/api/v1/questions", encode(questionapp.CreateInput{QuestionCode: "STEM-REPLACE", OwnerType: question.OwnerPlatform, Version: baseline}), "application/json", "", 201, &created)
	qid := created.Question.ID
	questionURL := "/api/v1/questions/" + qid
	workflow := func(version int, status question.WorkflowStatus) {
		t.Helper()
		call(admin, "PATCH", questionURL+"/workflow", encode(questionapp.WorkflowInput{ExpectedCurrentVersion: version, Status: status}), "application/json", "", 200, nil)
	}
	workflow(1, question.WorkflowPendingReview)
	workflow(1, question.WorkflowApproved)
	exec(`WITH added AS (
	 INSERT INTO assessments(id,assessment_code,workflow_status) VALUES ($1,'STEM-ASSESS','approved') RETURNING id)
	 INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,show_answers,show_results_report)
	 SELECT id,1,'Stem fixture',$2,$3,'normal','exam',true,true FROM added`, assessmentID, path, subject)
	exec(`INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES ($1,1,$2,1)`, assessmentID, qid)
	if _, err := attempts.SetPublication(ctx, admin.User.ID, assessmentID, 1, true); err != nil {
		t.Fatal(err)
	}
	pinned, err := attempts.Start(ctx, learner.User.ID, assessmentID, "before-replacement")
	if err != nil || len(pinned.Questions) != 1 || pinned.Questions[0].ImageURL != oldURL {
		t.Fatalf("initial pin: %+v %v", pinned.Questions, err)
	}

	figure, err := base64.StdEncoding.DecodeString("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA")
	if err != nil {
		t.Fatal(err)
	}
	digest := fmt.Sprintf("%x", sha256.Sum256(figure))
	var uploaded struct {
		Asset struct{ ID, PublicURL, SHA256 string }
	}
	uploadURL := "/api/v1/media/question-figures/" + qid + "/2"
	call(learner, "PUT", uploadURL, figure, "image/webp", digest, 403, nil)
	call(admin, "PUT", uploadURL, figure, "image/webp", digest, 200, &uploaded)
	if uploaded.Asset.SHA256 != digest || uploaded.Asset.PublicURL != media.DraftFigurePath(uploaded.Asset.ID) {
		t.Fatalf("invalid scoped upload: %+v", uploaded.Asset)
	}
	call(learner, "GET", uploaded.Asset.PublicURL, nil, "", "", 404, nil)
	if got := call(admin, "GET", uploaded.Asset.PublicURL, nil, "", "", 200, nil); !bytes.Equal(got, figure) {
		t.Fatal("staff read back different figure bytes")
	}
	updated := baseline
	updated.ImageAssetID, updated.TextContent = uploaded.Asset.ID, "revised stem"
	updated.Hint = "Reviewed hint fixture"
	updated.AIContext = json.RawMessage(`{"context":"keep this","visualDescription":"PRIVATE-CONTEXT-FIXTURE","mathExpressions":[{"latex":"x^2","spokenArabic":"مربع س","provenance":"retained"}]}`)
	appendBody := encode(map[string]any{"version": updated, "expectedCurrentVersion": 1})
	call(learner, "POST", questionURL+"/versions", appendBody, "application/json", "", 403, nil)
	call(admin, "POST", questionURL+"/versions", appendBody, "application/json", "", 200, nil)
	call(admin, "POST", questionURL+"/versions", appendBody, "application/json", "", 409, nil)
	call(admin, "PUT", uploadURL, figure, "image/webp", digest, 409, nil)
	var staff struct {
		Question struct {
			CurrentVersion    int
			WorkflowStatus    question.WorkflowStatus
			Version           questionapp.VersionInput
			Options           []questionapp.OptionInput
			SkillLinks        []questionapp.SkillLinkInput
			PathID, SubjectID string
		}
	}
	call(admin, "GET", questionURL+"/staff", nil, "", "", 200, &staff)
	readBack := staff.Question.Version
	readBack.PathID, readBack.SubjectID, readBack.Options, readBack.SkillLinks = staff.Question.PathID, staff.Question.SubjectID, staff.Question.Options, staff.Question.SkillLinks
	for _, pair := range [][2]json.RawMessage{{readBack.SourceMeta, updated.SourceMeta}, {readBack.AIContext, updated.AIContext}, {readBack.VoiceExplanation, updated.VoiceExplanation}} {
		var a, b any
		if json.Unmarshal(pair[0], &a) != nil || json.Unmarshal(pair[1], &b) != nil || !reflect.DeepEqual(a, b) {
			t.Fatalf("metadata changed: %s vs %s", pair[0], pair[1])
		}
	}
	readBack.SourceMeta, readBack.AIContext, readBack.VoiceExplanation = updated.SourceMeta, updated.AIContext, updated.VoiceExplanation
	if staff.Question.CurrentVersion != 2 || staff.Question.WorkflowStatus != question.WorkflowPendingReview || !reflect.DeepEqual(readBack, updated) {
		t.Fatalf("unexpected staff read-back: %+v", staff.Question)
	}
	var published struct {
		Question struct {
			Version        int
			Text, ImageURL string
		}
	}
	if body := call(learner, "GET", questionURL, nil, "", "", 200, &published); bytes.Contains(body, []byte("PRIVATE-CONTEXT-FIXTURE")) || bytes.Contains(body, []byte("Reviewed hint fixture")) {
		t.Fatal("private editorial context or pending hint leaked to learner")
	}
	if published.Question.Version != 1 || published.Question.Text != baseline.TextContent || published.Question.ImageURL != oldURL {
		t.Fatalf("published head changed before review: %+v", published.Question)
	}
	call(learner, "GET", uploaded.Asset.PublicURL, nil, "", "", 404, nil)
	workflow(2, question.WorkflowApproved) // Test fixture only, not part of the editor flow.
	if body := call(learner, "GET", questionURL, nil, "", "", 200, &published); bytes.Contains(body, []byte("PRIVATE-CONTEXT-FIXTURE")) {
		t.Fatal("private tutor context leaked even after approval")
	}
	if published.Question.Version != 2 || published.Question.ImageURL != uploaded.Asset.PublicURL {
		t.Fatalf("approval did not release the new version: %+v", published.Question)
	}
	if got := call(learner, "GET", uploaded.Asset.PublicURL, nil, "", "", 200, nil); !bytes.Equal(got, figure) {
		t.Fatal("released figure bytes changed")
	}
	if _, err := attempts.SaveAnswer(ctx, learner.User.ID, pinned.ID, qid, assessment.AnswerWrite{SelectedOptionIndex: &key}); err != nil {
		t.Fatal(err)
	}
	if _, err := attempts.Submit(ctx, learner.User.ID, pinned.ID, "submit-original-stem-pin"); err != nil {
		t.Fatal(err)
	}
	review, err := attempts.GetResultDetail(ctx, learner.User.ID, pinned.ID)
	if err != nil || len(review.Questions) != 1 || review.Questions[0].QuestionVersion != 1 || review.Questions[0].ImageURL != oldURL || !review.Questions[0].Correct {
		t.Fatalf("frozen assessment review no longer serves and scores the original image: %+v, %v", review.Questions, err)
	}
}
