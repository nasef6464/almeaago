package assessmenthttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	app "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type visibilityRepo struct {
	app.Repository
	item assessment.Assessment
}

type rejectedVisibilityCSRF struct{ staticAuth }

func (rejectedVisibilityCSRF) VerifyCSRF(identityapp.Authenticated, string) error {
	return errors.New("invalid csrf")
}

func (r *visibilityRepo) Get(context.Context, string) (assessment.Assessment, error) {
	return r.item, nil
}
func (r *visibilityRepo) Create(_ context.Context, _ string, w assessment.Write) (assessment.Assessment, error) {
	return assessment.Assessment{
		ID:                "00000000-0000-4000-8000-000000000001",
		Code:              w.Code,
		OwnerType:         w.OwnerType,
		OwnerUserID:       w.OwnerUserID,
		OwnerSchoolID:     w.OwnerSchoolID,
		AssignedTeacherID: w.AssignedTeacherID,
		WorkflowStatus:    assessment.WorkflowPendingReview,
		Revision:          1,
		Version:           w.Version,
	}, nil
}
func (r *visibilityRepo) CanManageSchool(context.Context, string, string) (bool, error) {
	return true, nil
}
func (r *visibilityRepo) SetVisibility(_ context.Context, _, _ string, rev int, visible bool) (assessment.Assessment, error) {
	if rev != r.item.Revision {
		return assessment.Assessment{}, assessment.ErrVersionConflict
	}
	r.item.IsVisible = visible
	r.item.Revision++
	return r.item, nil
}

func TestVisibilityEndpointAuthorizationAndRevision(t *testing.T) {
	const testID = "00000000-0000-4000-8000-000000000001"
	repo := &visibilityRepo{item: assessment.Assessment{ID: testID, WorkflowStatus: assessment.WorkflowApproved, Revision: 1, IsPublished: true, IsVisible: true}}
	request := func(role identity.Role, body string) int {
		h := New(app.NewService(repo), staticAuth{user: identity.User{ID: "actor", Roles: []identity.Role{role}}})
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/"+testID+"/visibility", strings.NewReader(body)))
		return w.Code
	}
	if got := request(identity.RoleTeacher, `{"expectedRevision":1,"isVisible":false}`); got != 403 {
		t.Fatalf("teacher status=%d", got)
	}
	w := httptest.NewRecorder()
	h := New(app.NewService(repo), rejectedVisibilityCSRF{staticAuth{user: identity.User{ID: "actor", Roles: []identity.Role{identity.RoleAdmin}}}})
	h.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/"+testID+"/visibility", strings.NewReader(`{"expectedRevision":1,"isVisible":false}`)))
	if w.Code != http.StatusForbidden || !repo.item.IsVisible {
		t.Fatalf("invalid csrf changed visibility: %d", w.Code)
	}
	if got := request(identity.RoleAdmin, `{"expectedRevision":1}`); got != 400 {
		t.Fatalf("missing visibility status=%d", got)
	}
	if got := request(identity.RoleAdmin, `{"expectedRevision":1,"isVisible":false}`); got != 200 || repo.item.IsVisible || !repo.item.IsPublished {
		t.Fatalf("hide status=%d item=%+v", got, repo.item)
	}
	if got := request(identity.RoleAdmin, `{"expectedRevision":1,"isVisible":true}`); got != 409 {
		t.Fatalf("stale status=%d", got)
	}
	if got := request(identity.RoleAdmin, `{"expectedRevision":2,"isVisible":true}`); got != 200 || !repo.item.IsVisible {
		t.Fatalf("show status=%d item=%+v", got, repo.item)
	}
}

func TestAssessmentDetailJSONUsesFrontendFieldNames(t *testing.T) {
	const testID = "00000000-0000-4000-8000-000000000001"
	repo := &visibilityRepo{item: assessment.Assessment{ID: testID, IsVisible: true, Revision: 1, Version: assessment.Version{PathID: "path"}, Questions: []assessment.QuestionPlacement{{QuestionID: "q", QuestionVersion: 4}}}}
	h := New(app.NewService(repo), staticAuth{user: identity.User{ID: "actor", Roles: []identity.Role{identity.RoleAdmin}}})
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/"+testID, nil))
	var response struct {
		Assessment map[string]json.RawMessage `json:"assessment"`
	}
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &response) != nil {
		t.Fatalf("response %d %s", w.Code, w.Body.String())
	}
	for _, key := range []string{"id", "isVisible", "revision", "version", "questions"} {
		if _, ok := response.Assessment[key]; !ok {
			t.Fatalf("missing %q in %s", key, w.Body.String())
		}
	}
	var version map[string]json.RawMessage
	var questions []map[string]json.RawMessage
	if json.Unmarshal(response.Assessment["version"], &version) != nil || json.Unmarshal(response.Assessment["questions"], &questions) != nil || len(questions) != 1 {
		t.Fatalf("invalid nested response: %s", w.Body.String())
	}
	if _, ok := version["pathId"]; !ok {
		t.Fatalf("missing pathId in %s", w.Body.String())
	}
	if _, ok := questions[0]["questionVersion"]; !ok {
		t.Fatalf("missing questionVersion in %s", w.Body.String())
	}
}

type noopAssignmentRepo struct{ app.AssignmentRepository }

func TestAssessmentHTTPRejectsMalformedUUIDsAndTrailingJSON(t *testing.T) {
	const (
		schoolID  = "00000000-0000-4000-8000-000000000011"
		pathID    = "00000000-0000-4000-8000-000000000021"
		teacherID = "00000000-0000-4000-8000-000000000031"
		validID   = "00000000-0000-4000-8000-000000000001"
	)
	repo := &visibilityRepo{item: assessment.Assessment{ID: validID, WorkflowStatus: assessment.WorkflowApproved, Revision: 1, IsPublished: true, IsVisible: true}}
	svc := app.NewService(repo)
	asvc := app.NewAssignmentService(noopAssignmentRepo{})
	h := NewWithAssignments(svc, staticAuth{user: identity.User{ID: "actor", Roles: []identity.Role{identity.RoleSchoolAdmin}}}, asvc)

	// Challenge 5: Malformed UUIDs return HTTP 400 (never 500 or 409)
	for _, tc := range []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodGet, "/not-a-uuid", ""},
		{http.MethodGet, "/?schoolId=not-a-uuid", ""},
		{http.MethodPost, "/not-a-uuid/workflow", `{"expectedRevision":1,"status":"pending_review"}`},
		{http.MethodPost, "/not-a-uuid/assignments", `{"schoolId":"` + schoolID + `","classIds":["` + validID + `"]}`},
		{http.MethodGet, "/assignments?assessmentId=bad-uuid", ""},
	} {
		w := httptest.NewRecorder()
		var req *http.Request
		if tc.body != "" {
			req = httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		} else {
			req = httptest.NewRequest(tc.method, tc.path, nil)
		}
		h.ServeHTTP(w, req)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("%s %s: expected 400, got %d body=%s", tc.method, tc.path, w.Code, w.Body.String())
		}
	}

	// Challenge 6: Trailing JSON tokens return HTTP 400
	for _, tc := range []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodPost, "/" + validID + "/visibility", `{"expectedRevision":1,"isVisible":false}{"extra":1}`},
		{http.MethodPost, "/", `{"code":"X","ownerType":"school","ownerSchoolId":"` + schoolID + `","version":{"title":"T","pathId":"` + pathID + `","kind":"normal","maxAttempts":1,"passingScore":60}} trailing`},
	} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body)))
		if w.Code != http.StatusBadRequest {
			t.Fatalf("trailing json %s %s: expected 400, got %d body=%s", tc.method, tc.path, w.Code, w.Body.String())
		}
	}

	// Challenge 1: School-owned create strips assignedTeacherId in HTTP payload
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/", strings.NewReader(
		`{"code":"SCH-HTTP-1","ownerType":"school","ownerSchoolId":"`+schoolID+`","assignedTeacherId":"`+teacherID+`","version":{"title":"School Exam","pathId":"`+pathID+`","kind":"normal","maxAttempts":1,"passingScore":60}}`,
	)))
	if w.Code != http.StatusCreated {
		t.Fatalf("school create expected 201, got %d body=%s", w.Code, w.Body.String())
	}
	if strings.Contains(w.Body.String(), teacherID) {
		t.Fatalf("school create leaked/persisted foreign assignedTeacherId: %s", w.Body.String())
	}
}
