package application

import (
	"context"
	"testing"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type assignmentFake struct {
	created assessment.AssignmentWrite
	page    assessment.AssignmentPage
	learner []assessment.LearnerAssignment
	more    bool
}

func (f *assignmentFake) CreateAssignment(_ context.Context, _ string, _ []identity.Role, _ string, w assessment.AssignmentWrite) (assessment.Assignment, error) {
	f.created = w
	return assessment.Assignment{ID: "x"}, nil
}
func (f *assignmentFake) ListAssignments(context.Context, string, []identity.Role, string, int, int) (assessment.AssignmentPage, error) {
	return f.page, nil
}
func (f *assignmentFake) SetAssignmentStatus(context.Context, string, []identity.Role, string, assessment.AssignmentStatus) (assessment.Assignment, error) {
	return assessment.Assignment{ID: "x"}, nil
}
func (f *assignmentFake) ListLearnerAssignments(context.Context, string, int, int) ([]assessment.LearnerAssignment, bool, error) {
	return f.learner, f.more, nil
}
func (f *assignmentFake) AssignmentResultSummary(context.Context, string, []identity.Role, string) (assessment.AssignmentResultSummary, error) {
	return assessment.AssignmentResultSummary{TargetCount: 2, SubmittedCount: 1}, nil
}
func (f *assignmentFake) AssessmentResultSummary(context.Context, string, []identity.Role, string) (assessment.AssignmentResultSummary, error) {
	return assessment.AssignmentResultSummary{TargetCount: 3, SubmittedCount: 2}, nil
}
func (f *assignmentFake) AssessmentResultSummaries(context.Context, string, []identity.Role, []string) ([]assessment.AssignmentResultSummary, error) {
	return []assessment.AssignmentResultSummary{{TargetCount: 3}}, nil
}
func (f *assignmentFake) AssessmentResultStudents(context.Context, string, []identity.Role, string, int, int) (assessment.AssignmentResultStudentPage, error) {
	return assessment.AssignmentResultStudentPage{Total: 1}, nil
}
func (f *assignmentFake) StartAssigned(context.Context, string, string, string) (assessment.Attempt, error) {
	return assessment.Attempt{ID: "a"}, nil
}
func TestAssignmentCreateRejectsEmptyAudience(t *testing.T) {
	s := NewAssignmentService(&assignmentFake{})
	_, e := s.Create(context.Background(), identity.User{ID: "u", Roles: []identity.Role{identity.RoleAdmin}}, "00000000-0000-4000-8000-000000000001", assessment.AssignmentWrite{SchoolID: "00000000-0000-4000-8000-000000000002"})
	if e != ErrInvalidInput {
		t.Fatalf("got %v", e)
	}
}
func TestAssignmentCreateRejectsInvalidWindow(t *testing.T) {
	s := NewAssignmentService(&assignmentFake{})
	now := time.Now()
	before := now.Add(-time.Minute)
	_, e := s.Create(context.Background(), identity.User{ID: "u", Roles: []identity.Role{identity.RoleAdmin}}, "00000000-0000-4000-8000-000000000001", assessment.AssignmentWrite{SchoolID: "00000000-0000-4000-8000-000000000002", UserIDs: []string{"00000000-0000-4000-8000-000000000003"}, OpensAt: &now, ClosesAt: &before})
	if e != ErrInvalidInput {
		t.Fatalf("got %v", e)
	}
}
func TestAssignmentListBounds(t *testing.T) {
	f := &assignmentFake{}
	s := NewAssignmentService(f)
	_, e := s.List(context.Background(), identity.User{ID: "u", Roles: []identity.Role{identity.RoleTeacher}}, "00000000-0000-4000-8000-000000000001", 0, 1000)
	if e != nil {
		t.Fatal(e)
	}
}
func TestAssignmentStudentCannotManage(t *testing.T) {
	s := NewAssignmentService(&assignmentFake{})
	_, e := s.Status(context.Background(), identity.User{ID: "u", Roles: []identity.Role{identity.RoleStudent}}, "00000000-0000-4000-8000-000000000001", assessment.AssignmentClosed)
	if e != ErrForbidden {
		t.Fatalf("got %v", e)
	}
}

func TestAssignmentResultsStaffOnly(t *testing.T) {
	s := NewAssignmentService(&assignmentFake{})
	id := "00000000-0000-4000-8000-000000000001"
	if _, e := s.Results(context.Background(), identity.User{ID: "u", Roles: []identity.Role{identity.RoleStudent}}, id); e != ErrForbidden {
		t.Fatalf("student: got %v", e)
	}
	if _, e := s.Results(context.Background(), identity.User{ID: "u", Roles: []identity.Role{identity.RoleTeacher}}, "nope"); e != ErrInvalidInput {
		t.Fatalf("invalid id: got %v", e)
	}
	got, e := s.Results(context.Background(), identity.User{ID: "u", Roles: []identity.Role{identity.RoleSupervisor}}, id)
	if e != nil || got.TargetCount != 2 || got.SubmittedCount != 1 {
		t.Fatalf("supervisor: %+v err=%v", got, e)
	}
}
