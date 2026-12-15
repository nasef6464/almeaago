package application

import (
	"context"
	"errors"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type enrollRepoStub struct {
	Repository
	calls int
	err   error
}

func (r *enrollRepoStub) EnrollFreeCourse(context.Context, string, string) (content.CourseEnrollmentResponse, error) {
	r.calls++
	return content.CourseEnrollmentResponse{}, r.err
}

// Regression: enroll/join with a malformed course id reached Postgres as a
// uuid cast and surfaced as 500. It must be ErrInvalidInput (400) before the
// repository is touched, while a well-formed but unknown id stays 404.
func TestEnrollFreeCourseRejectsMalformedCourseID(t *testing.T) {
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	for _, id := range []string{"", "  ", "not-a-uuid", "123", "00000000-0000-4000-8000-00000000000g"} {
		repo := &enrollRepoStub{}
		svc := NewService(repo)
		if _, err := svc.EnrollFreeCourse(context.Background(), student, id); !errors.Is(err, ErrInvalidInput) {
			t.Errorf("courseID %q: err = %v, want ErrInvalidInput", id, err)
		}
		if repo.calls != 0 {
			t.Errorf("courseID %q: repository called %d times, want 0", id, repo.calls)
		}
	}
}

func TestEnrollFreeCourseUnknownWellFormedIDStaysNotFound(t *testing.T) {
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	repo := &enrollRepoStub{err: content.ErrNotFound}
	svc := NewService(repo)
	_, err := svc.EnrollFreeCourse(context.Background(), student, "00000000-0000-4000-8000-00000000dead")
	if !errors.Is(err, content.ErrNotFound) {
		t.Fatalf("err = %v, want content.ErrNotFound", err)
	}
	if repo.calls != 1 {
		t.Fatalf("repository called %d times, want 1", repo.calls)
	}
}
