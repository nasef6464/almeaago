package application

import (
	"context"
	"errors"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type worksheetRepo struct {
	*stubRepo
	called              bool
	actor, assessmentID string
	revision            int
	key                 bool
}

func (r *worksheetRepo) ReadTeacherWorksheet(_ context.Context, actor, id string, rev int, key bool) (assessment.Worksheet, error) {
	r.called = true
	r.actor = actor
	r.assessmentID = id
	r.revision = rev
	r.key = key
	return assessment.Worksheet{AssessmentID: id, Revision: rev}, nil
}
func TestTeacherWorksheetRestrictsRolesAndInputs(t *testing.T) {
	r := &worksheetRepo{stubRepo: &stubRepo{}}
	svc := NewService(r)
	for _, role := range []identity.Role{identity.RoleAdmin, identity.RoleStudent, identity.RoleSupervisor, identity.RoleSchoolAdmin, identity.RoleParent} {
		_, err := svc.TeacherWorksheet(context.Background(), identity.User{ID: teacher().ID, Roles: []identity.Role{role}}, publicationAssessmentID, 1, true)
		if !errors.Is(err, ErrForbidden) || r.called {
			t.Fatalf("non-teacher %s reached repository: %v", role, err)
		}
	}
	for _, rev := range []int{0, -1} {
		if _, err := svc.TeacherWorksheet(context.Background(), teacher(), publicationAssessmentID, rev, true); !errors.Is(err, ErrInvalidInput) || r.called {
			t.Fatalf("bad revision: %v", err)
		}
	}
	if _, err := svc.TeacherWorksheet(context.Background(), teacher(), "invalid", 1, false); !errors.Is(err, ErrInvalidInput) || r.called {
		t.Fatalf("bad id: %v", err)
	}
	out, err := svc.TeacherWorksheet(context.Background(), teacher(), publicationAssessmentID, 7, false)
	if err != nil || out.Revision != 7 || !r.called || r.key || r.actor != teacher().ID || r.assessmentID != publicationAssessmentID || r.revision != 7 {
		t.Fatalf("expected scoped read: %+v %v", out, err)
	}
	_, err = svc.TeacherWorksheet(context.Background(), teacher(), publicationAssessmentID, 7, true)
	if err != nil || !r.key {
		t.Fatalf("explicit key not propagated: %v", err)
	}
}
