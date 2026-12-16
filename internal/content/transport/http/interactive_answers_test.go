package contenthttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	app "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type interactiveAnswersHTTPRepo struct {
	app.Repository
	lesson content.LearnerLessonDetail
	stored []string
	adds   [][]string
}

func (r *interactiveAnswersHTTPRepo) GetLearnerCourseLesson(context.Context, string, string) (content.LearnerLessonDetail, error) {
	return r.lesson, nil
}
func (r *interactiveAnswersHTTPRepo) ListInteractiveAnswers(context.Context, string, string, string) ([]string, error) {
	return r.stored, nil
}
func (r *interactiveAnswersHTTPRepo) AddInteractiveAnswers(_ context.Context, _, _, _ string, ids []string) error {
	r.adds = append(r.adds, append([]string(nil), ids...))
	return nil
}

func TestInteractiveAnswersHTTPRequiresOwnerCSRFAndAuthoredQuestion(t *testing.T) {
	repo := &interactiveAnswersHTTPRepo{
		lesson: content.LearnerLessonDetail{
			LearnerLessonSummary: content.LearnerLessonSummary{ID: "lesson-1", LessonType: content.LessonVideo, IsPreview: true},
			ContentText:          "{\"interactiveQuestions\":[{\"id\":\"q1\"},{\"id\":\"q2\"}]}",
		},
		stored: []string{"q1", "retired"},
	}
	service := app.NewService(repo)
	student := authStub{auth: identityapp.Authenticated{User: identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}}}
	path := "/courses/course-1/lessons/lesson-1/interactive-answers"
	request := func(auth authStub, method, url, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		NewLearningSpaces(service, auth).ServeHTTP(w, httptest.NewRequest(method, url, strings.NewReader(body)))
		return w
	}

	w := request(student, http.MethodGet, path, "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), "\"answeredQuestionIds\":[\"q1\"]") || !strings.Contains(w.Body.String(), "\"accountId\":\"student-1\"") {
		t.Fatalf("get must filter retired ids: %d %s", w.Code, w.Body.String())
	}
	if w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("student progress must not be cached: %q", w.Header().Get("Cache-Control"))
	}

	w = request(authStub{auth: student.auth, csrfErr: errors.New("denied")}, http.MethodPost, path, "{\"accountId\":\"student-1\",\"questionIds\":[\"q2\"]}")
	if w.Code != 403 || len(repo.adds) != 0 {
		t.Fatalf("csrf must block write: %d %s", w.Code, w.Body.String())
	}
	w = request(student, http.MethodPost, path, "{\"accountId\":\"another-account\",\"questionIds\":[\"q2\"]}")
	if w.Code != 403 || len(repo.adds) != 0 {
		t.Fatalf("foreign account must be forbidden: %d %s", w.Code, w.Body.String())
	}
	w = request(student, http.MethodPost, path, "{\"accountId\":\"student-1\",\"questionIds\":[\"retired\"]}")
	if w.Code != 400 || len(repo.adds) != 0 {
		t.Fatalf("question outside current authored set must be rejected: %d %s", w.Code, w.Body.String())
	}
	w = request(student, http.MethodPost, path, "{\"accountId\":\"student-1\",\"questionIds\":[\"q2\"]}")
	if w.Code != 200 || len(repo.adds) != 1 || len(repo.adds[0]) != 1 || repo.adds[0][0] != "q2" || !strings.Contains(w.Body.String(), "\"accountId\":\"student-1\"") {
		t.Fatalf("valid progress write: %d %s adds=%v", w.Code, w.Body.String(), repo.adds)
	}

	teacher := authStub{auth: identityapp.Authenticated{User: identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}}}
	w = request(teacher, http.MethodGet, path, "")
	if w.Code != 403 {
		t.Fatalf("teacher role must not read learner interactive progress: %d %s", w.Code, w.Body.String())
	}
}
