package contenthttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type enrollRepoStub struct {
	contentapp.Repository
	enrollments int
}

func (s *enrollRepoStub) EnrollFreeCourse(
	_ context.Context, _, courseID string,
) (content.CourseEnrollmentResponse, error) {
	s.enrollments++
	return content.CourseEnrollmentResponse{
		Success: true, Enrolled: true, CourseID: courseID,
		Message: "Enrolled in course successfully",
	}, nil
}

type enrollAuthStub struct{ validToken string }

func (s enrollAuthStub) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{
		User: identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}},
	}, nil
}

func (s enrollAuthStub) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != s.validToken {
		return errors.New("invalid csrf token")
	}
	return nil
}

func TestEnrollCourseRequiresCSRFToken(t *testing.T) {
	for _, path := range []string{"/00000000-0000-4000-8000-0000000000f1/enroll", "/00000000-0000-4000-8000-0000000000f1/join"} {
		for _, token := range []string{"", "forged-token"} {
			repo := &enrollRepoStub{}
			handler := NewCourses(contentapp.NewService(repo), enrollAuthStub{validToken: "valid-token"})
			req := httptest.NewRequest(http.MethodPost, path, nil)
			if token != "" {
				req.Header.Set("X-CSRF-Token", token)
			}
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if rec.Code != http.StatusForbidden {
				t.Errorf("POST %s with token %q: expected 403, got %d: %s",
					path, token, rec.Code, rec.Body.String())
			}
			if repo.enrollments != 0 {
				t.Errorf("POST %s with token %q: enrollment ran despite missing CSRF verification",
					path, token)
			}
		}

		repo := &enrollRepoStub{}
		handler := NewCourses(contentapp.NewService(repo), enrollAuthStub{validToken: "valid-token"})
		req := httptest.NewRequest(http.MethodPost, path, nil)
		req.Header.Set("X-CSRF-Token", "valid-token")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Errorf("POST %s with valid token: expected 200, got %d: %s",
				path, rec.Code, rec.Body.String())
		}
		if repo.enrollments != 1 {
			t.Errorf("POST %s with valid token: expected one enrollment, got %d", path, repo.enrollments)
		}
	}
}
