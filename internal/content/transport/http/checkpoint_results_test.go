package contenthttp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	app "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/platform/checkpoints"
)

type checkpointHTTPRepo struct {
	interactiveAnswersHTTPRepo
	results []checkpoints.Result
}

func (r *checkpointHTTPRepo) ListCheckpointResults(context.Context, string, string, string, string) ([]checkpoints.Result, error) {
	return r.results, nil
}
func (r *checkpointHTTPRepo) SaveCheckpointResult(_ context.Context, _, _, _, _ string, _ int, result checkpoints.Result) error {
	r.results = append(r.results, result)
	return nil
}

func TestCheckpointHTTPGradesServerOnly(t *testing.T) {
	repo := &checkpointHTTPRepo{}
	repo.lesson = content.LearnerLessonDetail{LearnerLessonSummary: content.LearnerLessonSummary{ID: "lesson-1", LessonType: content.LessonVideo, IsPreview: true}, CheckpointRevision: 7, ContentText: `{"interactiveQuestions":[{"id":"q1","mustPass":true,"inlineQuestion":{"text":"Q","options":["A","B"],"correctOptionIndex":1}}]}`}
	h := NewLearningSpaces(app.NewService(repo), authStub{auth: identityapp.Authenticated{User: identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}}})
	path := "/courses/course-1/lessons/lesson-1"
	request := func(method, url, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, url, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer synthetic-test")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		return w
	}
	w := request(http.MethodGet, path, "")
	if w.Code != 200 || strings.Contains(w.Body.String(), "correctOptionIndex") || !strings.Contains(w.Body.String(), `"checkpointRevision":7`) {
		t.Fatalf("unsafe projection: %d %s", w.Code, w.Body.String())
	}
	path += "/interactive-answers/submit"
	for _, tc := range []struct {
		body     string
		status   int
		contains string
	}{
		{`{"accountId":"wrong","questionId":"q1","checkpointRevision":7,"selectedOptionIndex":1}`, 403, ""},
		{`{"accountId":"student-1","questionId":"q1","checkpointRevision":6,"selectedOptionIndex":1}`, 409, ""},
		{`{"accountId":"student-1","questionId":"q1","checkpointRevision":7,"selectedOptionIndex":5}`, 400, ""},
		{`{"accountId":"student-1","questionId":"q1","checkpointRevision":7,"dismiss":true}`, 400, ""},
		{`{"accountId":"student-1","questionId":"q1","checkpointRevision":7,"selectedOptionIndex":0}`, 200, `"completed":false`},
		{`{"accountId":"student-1","questionId":"q1","checkpointRevision":7,"selectedOptionIndex":1}`, 200, `"completed":true,"correctOptionIndex":1`},
	} {
		w = request(http.MethodPost, path, tc.body)
		// The key stays absent (never null) until the attempt completes.
		leaksKey := !strings.Contains(tc.contains, "correctOptionIndex") && strings.Contains(w.Body.String(), "correctOptionIndex")
		if w.Code != tc.status || !strings.Contains(w.Body.String(), tc.contains) || leaksKey {
			t.Fatalf("status %d expected %d: %s", w.Code, tc.status, w.Body.String())
		}
	}
	if len(repo.results) != 1 || !repo.results[0].Passed {
		t.Fatalf("unexpected results: %+v", repo.results)
	}
}
