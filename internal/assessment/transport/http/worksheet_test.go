package assessmenthttp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	app "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type worksheetHTTPRepo struct {
	app.Repository
	calls int
}

func (r *worksheetHTTPRepo) ReadTeacherWorksheet(_ context.Context, actor, id string, rev int, key bool) (assessment.Worksheet, error) {
	r.calls++
	out := assessment.Worksheet{AssessmentID: id, Revision: rev, Questions: []assessment.LearnerQuestion{{ID: "question", Version: 1, Text: "sample"}}}
	if key {
		out.AnswerKey = []assessment.WorksheetAnswer{{QuestionID: "question", QuestionVersion: 1, CorrectOptionIndex: 0}}
	}
	return out, nil
}
func TestWorksheetEndpointExplicitKeyPrivateAndRole(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000001"
	repo := &worksheetHTTPRepo{}
	request := func(role identity.Role, query string) *httptest.ResponseRecorder {
		h := New(app.NewService(repo), staticAuth{user: identity.User{ID: id, Roles: []identity.Role{role}}})
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/"+id+"/worksheet"+query, nil))
		return w
	}
	for _, q := range []string{"", "?expectedRevision=1&answerKey=1", "?expectedRevision=1&answerKey=true&answerKey=false", "?expectedRevision=1&expectedRevision=2", "?expectedRevision=1&other=1"} {
		if w := request(identity.RoleTeacher, q); w.Code != 400 {
			t.Fatalf("invalid query %q: %d", q, w.Code)
		}
	}
	if w := request(identity.RoleStudent, "?expectedRevision=1&answerKey=true"); w.Code != 403 || repo.calls != 0 {
		t.Fatalf("student: %d, calls=%d", w.Code, repo.calls)
	}
	if w := request(identity.RoleTeacher, "?expectedRevision=1"); w.Code != 200 || w.Header().Get("Cache-Control") != "private, no-store" || strings.Contains(w.Body.String(), "correctOptionIndex") {
		t.Fatalf("question sheet not private or contained key: %d", w.Code)
	}
	if w := request(identity.RoleTeacher, "?expectedRevision=1&answerKey=true"); w.Code != 200 || !strings.Contains(w.Body.String(), "correctOptionIndex") || w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("answer key: %d", w.Code)
	}
}
