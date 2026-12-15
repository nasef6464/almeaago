package questionhttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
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
	current question.Question
}

func (r *repoStub) Create(context.Context, string, question.CreateCommand) (question.Question, error) {
	return r.current, nil
}
func (r *repoStub) AppendVersion(context.Context, string, string, int, question.VersionCommand) (question.Question, error) {
	return r.current, nil
}
func (r *repoStub) SetWorkflow(context.Context, string, string, int, question.WorkflowStatus, string) (question.Question, error) {
	return r.current, nil
}
func (r *repoStub) Get(context.Context, string) (question.Question, error) {
	return r.current, nil
}
func (r *repoStub) List(_ context.Context, query question.ListQuery) (question.QuestionPage, error) {
	return question.QuestionPage{Page: query.Page, Limit: query.Limit}, nil
}
func (r *repoStub) Coverage(_ context.Context, query question.CoverageQuery) (question.Coverage, error) {
	return question.Coverage{SkillPage: query.SkillPage, SkillLimit: query.SkillLimit}, nil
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
	// D6: approved preview is a staff consumer; a student ID lookup without
	// entitlement context is forbidden (covered in application tests).
	auth := identityapp.Authenticated{User: identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}}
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
