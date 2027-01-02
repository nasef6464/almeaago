package questionhttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	questionformula "github.com/nasef6464/almeaago/internal/questionbank/validation/formula"
)

type authStub struct {
	auth    identityapp.Authenticated
	authErr error
	csrfErr error
}

func (a authStub) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return a.auth, a.authErr
}

func (a authStub) VerifyCSRF(identityapp.Authenticated, string) error {
	return a.csrfErr
}

type repoStub struct {
	current         question.Question
	savedCollection question.Collection
	workflowCalls   int
	appendCalls     int
}

func (r *repoStub) Create(context.Context, string, question.CreateCommand) (question.Question, error) {
	return r.current, nil
}
func (r *repoStub) AppendVersion(context.Context, string, string, int, bool, question.VersionCommand) (question.Question, error) {
	r.appendCalls++
	return r.current, nil
}
func (r *repoStub) SetWorkflow(context.Context, string, string, int, question.WorkflowStatus, question.WorkflowStatus, string) (question.Question, error) {
	r.workflowCalls++
	return r.current, nil
}
func (r *repoStub) Get(context.Context, string) (question.Question, error) {
	return r.current, nil
}
func (r *repoStub) GetPublished(context.Context, string) (question.Question, error) {
	if r.current.WorkflowStatus != question.WorkflowApproved {
		return question.Question{}, question.ErrNotFound
	}
	return r.current, nil
}

func (r *repoStub) List(_ context.Context, query question.ListQuery) (question.QuestionPage, error) {
	return question.QuestionPage{Page: query.Page, Limit: query.Limit}, nil
}
func (r *repoStub) Coverage(_ context.Context, query question.CoverageQuery) (question.Coverage, error) {
	return question.Coverage{SkillPage: query.SkillPage, SkillLimit: query.SkillLimit}, nil
}
func (r *repoStub) ListCollections(context.Context, string, string) ([]question.Collection, error) {
	return nil, nil
}
func (r *repoStub) SaveCollection(_ context.Context, _ string, c question.Collection) (question.Collection, error) {
	if c.ID == "" {
		c.ID = "11111111-1111-4111-8111-111111111111"
	}
	c.QuestionCount = 3
	r.savedCollection = c
	return c, nil
}
func (r *repoStub) QuestionCollectionIDs(context.Context, string) ([]string, error) { return nil, nil }
func (r *repoStub) SetQuestionCollectionIDs(context.Context, string, string, []string) error {
	return nil
}

func TestCollectionLifecycleFieldsDecodeOverLegacyEmbeddedShape(t *testing.T) {
	repo := &repoStub{}
	service := questionapp.NewService(repo)
	auth := identityapp.Authenticated{User: identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}}
	handler := New(service, authStub{auth: auth})
	body := `{"pathId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","subjectId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","name":"بنك دورة الحياة","color":"blue","description":"وصف البنك","sortOrder":7,"isArchived":true,"showPractice":true}`
	request := httptest.NewRequest(http.MethodPost, "/collections", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d body=%s", response.Code, response.Body.String())
	}
	for _, want := range []string{`"description":"وصف البنك"`, `"sortOrder":7`, `"isArchived":true`, `"questionCount":3`} {
		if !strings.Contains(response.Body.String(), want) {
			t.Fatalf("missing %s in response %s", want, response.Body.String())
		}
	}
	if repo.savedCollection.Description != "وصف البنك" || repo.savedCollection.SortOrder != 7 || !repo.savedCollection.IsArchived ||
		!repo.savedCollection.DescriptionSet || !repo.savedCollection.SortOrderSet || !repo.savedCollection.IsArchivedSet {
		t.Fatalf("lifecycle fields/decoding flags not preserved: %+v", repo.savedCollection)
	}
	legacyBody := `{"pathId":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","subjectId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","name":"بنك قديم","color":"blue"}`
	legacyRequest := httptest.NewRequest(http.MethodPut, "/collections/11111111-1111-4111-8111-111111111111", strings.NewReader(legacyBody))
	legacyRequest.Header.Set("Content-Type", "application/json")
	legacyResponse := httptest.NewRecorder()
	handler.ServeHTTP(legacyResponse, legacyRequest)
	if legacyResponse.Code != http.StatusOK {
		t.Fatalf("legacy update expected 200, got %d body=%s", legacyResponse.Code, legacyResponse.Body.String())
	}
	if repo.savedCollection.DescriptionSet || repo.savedCollection.SortOrderSet || repo.savedCollection.IsArchivedSet {
		t.Fatalf("omitted lifecycle fields must not overwrite: %+v", repo.savedCollection)
	}
}

func approvedQuestion() question.Question {
	correct := 1
	return question.Question{
		ID:             "11111111-1111-4111-8111-111111111111",
		QuestionCode:   "Q-001",
		CurrentVersion: 3,
		WorkflowStatus: question.WorkflowApproved,
		PathID:         "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
		SubjectID:      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
		ReviewerNotes:  "private review notes",
		Version: question.QuestionVersion{
			Version:                3,
			QuestionType:           question.QuestionMCQ,
			TextContent:            "Visible prompt",
			ImageAssetID:           "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
			ImageAlt:               "Accessible image description",
			OptionsEmbeddedInImage: true,
			CorrectOptionIndex:     &correct,
			Explanation:            "private explanation",
			Hint:                   "private hint",
			SolvingStrategy:        "private strategy",
			SourceMeta:             []byte(`{"documentCode":"secret-source"}`),
			AIContext:              []byte(`{"readableText":"AI readable question","visualDescription":"AI visual description","optionTexts":["A","B","C","D"],"requiredData":["private"]}`),
			VoiceExplanation:       []byte(`{"text":"private voice explanation"}`),
			Difficulty:             "medium",
			ExamType:               "qudurat",
		},
		Options:    []question.Option{{Index: 0, Text: "A"}, {Index: 1, Text: "B"}},
		SkillLinks: []question.SkillLink{{SkillID: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", RelationType: question.RelationMain}},
	}
}

func TestLearnerProjectionStripsAnswerAndPrivateAIFields(t *testing.T) {
	repo := &repoStub{current: approvedQuestion()}
	service := questionapp.NewService(repo)
	auth := identityapp.Authenticated{User: identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}}
	handler := New(service, authStub{auth: auth})

	request := httptest.NewRequest(http.MethodGet, "/11111111-1111-4111-8111-111111111111", nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d body=%s", response.Code, response.Body.String())
	}
	body := response.Body.String()
	for _, forbidden := range []string{"correctOptionIndex", "private explanation", "private hint", "private strategy", "secret-source", "requiredData", "reviewerNotes", "voiceExplanation"} {
		if strings.Contains(body, forbidden) {
			t.Fatalf("learner response leaked %q: %s", forbidden, body)
		}
	}
	for _, required := range []string{`"questionCode":"Q-001"`, `"imageAssetId":"dddddddd-dddd-4ddd-8ddd-dddddddddddd"`, `"imageAlt":"Accessible image description"`, `"embeddedOptionTexts":["A","B","C","D"]`} {
		if !strings.Contains(body, required) {
			t.Fatalf("learner response missing %s: %s", required, body)
		}
	}
}

func TestLearnerCannotReadUnapprovedQuestion(t *testing.T) {
	row := approvedQuestion()
	row.WorkflowStatus = question.WorkflowDraft
	service := questionapp.NewService(&repoStub{current: row})
	auth := identityapp.Authenticated{User: identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}}
	handler := New(service, authStub{auth: auth})

	request := httptest.NewRequest(http.MethodGet, "/11111111-1111-4111-8111-111111111111", nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d body=%s", response.Code, response.Body.String())
	}
}

func TestQuestionMutationRequiresCSRF(t *testing.T) {
	service := questionapp.NewService(&repoStub{current: approvedQuestion()})
	auth := identityapp.Authenticated{User: identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}}
	handler := New(service, authStub{auth: auth, csrfErr: errors.New("bad csrf")})

	request := httptest.NewRequest(http.MethodPatch, "/11111111-1111-4111-8111-111111111111/workflow", strings.NewReader(`{"expectedCurrentVersion":3,"status":"archived"}`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d body=%s", response.Code, response.Body.String())
	}
}

func TestStaffListRejectsInvalidBooleanFilter(t *testing.T) {
	service := questionapp.NewService(&repoStub{})
	auth := identityapp.Authenticated{User: identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}}
	handler := New(service, authStub{auth: auth})

	request := httptest.NewRequest(http.MethodGet, "/?withVideo=maybe", nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d body=%s", response.Code, response.Body.String())
	}
}

func TestParseListQuestionImageFilter(t *testing.T) {
	for _, tc := range []struct {
		query    string
		expected *bool
		valid    bool
	}{
		{"", nil, true}, {"?withImage=true", new(true), true},
		{"?withImage=false", new(false), true}, {"?withImage=maybe", nil, false},
	} {
		got, ok := parseListQuery(httptest.NewRequest(http.MethodGet, "/"+tc.query, nil))
		if ok != tc.valid || (got.WithImage == nil) != (tc.expected == nil) ||
			(got.WithImage != nil && tc.expected != nil && *got.WithImage != *tc.expected) {
			t.Fatalf("%q: unexpected image filter %v / %v", tc.query, got.WithImage, ok)
		}
	}
}

func TestCoverageUsesSeparateSkillPagination(t *testing.T) {
	service := questionapp.NewService(&repoStub{})
	auth := identityapp.Authenticated{User: identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}}
	handler := New(service, authStub{auth: auth})

	request := httptest.NewRequest(http.MethodGet, "/coverage?skillPage=2&skillLimit=50", nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d body=%s", response.Code, response.Body.String())
	}
	body := response.Body.String()
	if !strings.Contains(body, `"skillPage":2`) || !strings.Contains(body, `"skillLimit":50`) {
		t.Fatalf("unexpected coverage paging: %s", body)
	}
}

func TestQuestionHTTPRejectsMalformedUUIDsAndTrailingJSON(t *testing.T) {
	service := questionapp.NewService(&repoStub{current: approvedQuestion()})
	auth := identityapp.Authenticated{User: identity.User{ID: "11111111-1111-4111-8111-111111111199", Roles: []identity.Role{identity.RoleAdmin}}}
	handler := New(service, authStub{auth: auth})

	// Challenge 5: Malformed UUIDs return HTTP 400
	for _, tc := range []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodGet, "/not-a-uuid", ""},
		{http.MethodPatch, "/not-a-uuid/workflow", `{"expectedCurrentVersion":1,"status":"pending_review"}`},
		{http.MethodDelete, "/not-a-uuid", ""},
		{http.MethodPost, "/", `{"questionCode":"Q-BAD-UUID","version":{"pathId":"bad-uuid","subjectId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","questionType":"mcq","textContent":"Q","correctOptionIndex":0,"options":[{"text":"A"},{"text":"B"}],"skillLinks":[{"skillId":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","relationType":"main"}]}}`},
	} {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		if tc.body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != http.StatusBadRequest {
			t.Fatalf("%s %s: expected 400, got %d body=%s", tc.method, tc.path, res.Code, res.Body.String())
		}
	}

	// Challenge 6: Trailing JSON tokens rejected with 400
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"questionCode":"Q-TRAIL"}{"extra":1}`))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusBadRequest {
		t.Fatalf("trailing json create: expected 400, got %d body=%s", res.Code, res.Body.String())
	}

	impHandler := New(service, authStub{auth: auth}, Options{Import: questionapp.NewImportService(nil, nil, 0)})
	impReq := httptest.NewRequest(http.MethodPost, "/import-batches", strings.NewReader(`{"batchId":"B1"} trailing`))
	impReq.Header.Set("Content-Type", "application/json")
	impRes := httptest.NewRecorder()
	impHandler.ServeHTTP(impRes, impReq)
	if impRes.Code != http.StatusBadRequest {
		t.Fatalf("trailing json import: expected 400, got %d body=%s", impRes.Code, impRes.Body.String())
	}
}

func TestFormulaApprovalHTTPFailsClosedWhenWorkerUnavailable(t *testing.T) {
	tests := []struct {
		name, path, prompt string
		status             int
	}{
		{"disabled formula", "", "$\\sin(س)$", http.StatusServiceUnavailable},
		{"disabled plain", "", "ما حاصل الجمع؟", http.StatusOK},
		{"missing worker", filepath.Join(t.TempDir(), "missing-worker"), "$x$", http.StatusServiceUnavailable},
	}
	if worker := os.Getenv("FORMULA_WORKER"); worker != "" {
		tests = append(tests, struct {
			name, path, prompt string
			status             int
		}{"unsupported RTL", worker, "$\\sin(س)$", http.StatusUnprocessableEntity})
		tests = append(tests, struct {
			name, path, prompt string
			status             int
		}{"valid RTL", worker, "$\\frac{١}{٢}$", http.StatusOK})
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			row := approvedQuestion()
			row.OwnerType = question.OwnerPlatform
			row.WorkflowStatus = question.WorkflowPendingReview
			row.PathCode = "QDR"
			row.Version.TextContent = tc.prompt
			row.Version.ImageAssetID = ""
			row.Version.OptionsEmbeddedInImage = false
			row.Version.SourceMeta = nil
			repo := &repoStub{current: row}
			validator, err := questionformula.NewApprovalValidator(tc.path, 5*time.Second)
			if err != nil {
				t.Fatal(err)
			}
			service := questionapp.NewService(repo).WithApprovalMathValidator(validator)
			auth := identityapp.Authenticated{User: identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}}
			handler := New(service, authStub{auth: auth})
			request := httptest.NewRequest(http.MethodPatch, "/"+row.ID+"/workflow", strings.NewReader(`{"expectedCurrentVersion":3,"status":"approved"}`))
			request.Header.Set("Content-Type", "application/json")
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != tc.status || (repo.workflowCalls == 1) != (tc.status == http.StatusOK) {
				t.Fatalf("status %d expected %d, workflow writes %d, body %s", response.Code, tc.status, repo.workflowCalls, response.Body.String())
			}
		})
	}
}

func TestRevisionNoteLengthErrorIdentifiesField(t *testing.T) {
	row := approvedQuestion()
	auth := identityapp.Authenticated{User: identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}}
	repo := &repoStub{current: row}
	handler := New(questionapp.NewService(repo), authStub{auth: auth})
	note := strings.Repeat("س", 500) + "x"
	body := `{"expectedCurrentVersion":3,"version":{"type":"mcq","pathId":"` + row.PathID + `","subjectId":"` + row.SubjectID + `","text":"example","revisionNote":"` + note + `"}}`
	request := httptest.NewRequest(http.MethodPost, "/"+row.ID+"/versions", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	result := response.Body.String()
	if response.Code != http.StatusBadRequest || !strings.Contains(result, "revisionNote") || !strings.Contains(result, "1000") || strings.Contains(result, note) || repo.appendCalls != 0 {
		t.Fatalf("expected specific rejection, status=%d body=%s writes=%d", response.Code, result, repo.appendCalls)
	}
}
