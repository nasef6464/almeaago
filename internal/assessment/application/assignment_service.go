package application

import (
	"context"
	"strings"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// AssignmentWriteRepository owns staff assignment mutations.
type AssignmentWriteRepository interface {
	CreateAssignment(context.Context, string, []identity.Role, string, assessment.AssignmentWrite) (assessment.Assignment, error)
	SetAssignmentStatus(context.Context, string, []identity.Role, string, assessment.AssignmentStatus) (assessment.Assignment, error)
}

// AssignmentReadRepository owns staff assignment reads.
type AssignmentReadRepository interface {
	ListAssignments(context.Context, string, []identity.Role, string, int, int) (assessment.AssignmentPage, error)
}

// AssignmentLearnerRepository is the learner-facing assignment gateway.
type AssignmentLearnerRepository interface {
	ListLearnerAssignments(context.Context, string, int, int) ([]assessment.LearnerAssignment, bool, error)
	StartAssigned(context.Context, string, string, string) (assessment.Attempt, error)
	ResumeAssigned(context.Context, string, string) (assessment.Attempt, error)
}

// AssignmentRepository composes the role interfaces so existing wiring can
// pass one repository adapter while AssignmentService depends on each role
// only where it needs it.
type AssignmentRepository interface {
	AssignmentWriteRepository
	AssignmentReadRepository
	AssignmentLearnerRepository
}

type AssignmentService struct {
	writes   AssignmentWriteRepository
	reads    AssignmentReadRepository
	learners AssignmentLearnerRepository
}

func NewAssignmentService(r AssignmentRepository) *AssignmentService {
	return &AssignmentService{writes: r, reads: r, learners: r}
}
func staff(a identity.User) bool {
	return a.HasRole(identity.RoleAdmin) || a.HasRole(identity.RoleTeacher) || a.HasRole(identity.RoleSupervisor) || a.HasRole(identity.RoleSchoolAdmin)
}
func (s *AssignmentService) Create(ctx context.Context, a identity.User, assessmentID string, w assessment.AssignmentWrite) (assessment.Assignment, error) {
	if !staff(a) {
		return assessment.Assignment{}, ErrForbidden
	}
	assessmentID = strings.TrimSpace(assessmentID)
	w.SchoolID = strings.TrimSpace(w.SchoolID)
	w.ExpectedClassID = strings.TrimSpace(w.ExpectedClassID)
	w.SupervisorMessage = strings.TrimSpace(w.SupervisorMessage)
	if !validUUID(assessmentID) || !validUUID(w.SchoolID) || len(w.SupervisorMessage) > 1000 || len(w.UserIDs) > 500 || len(w.ClassIDs) > 100 || len(w.UserIDs)+len(w.ClassIDs) == 0 {
		return assessment.Assignment{}, ErrInvalidInput
	}
	if w.ExpectedClassID != "" && (!a.HasRole(identity.RoleTeacher) || !validUUID(w.ExpectedClassID) || len(w.ClassIDs) != 0 || len(w.UserIDs) == 0 || len(w.UserIDs) > 30) {
		return assessment.Assignment{}, ErrInvalidInput
	}
	for i := range w.UserIDs {
		w.UserIDs[i] = strings.TrimSpace(w.UserIDs[i])
		if !validUUID(w.UserIDs[i]) {
			return assessment.Assignment{}, ErrInvalidInput
		}
	}
	for i := range w.ClassIDs {
		w.ClassIDs[i] = strings.TrimSpace(w.ClassIDs[i])
		if !validUUID(w.ClassIDs[i]) {
			return assessment.Assignment{}, ErrInvalidInput
		}
	}
	if w.OpensAt != nil && w.ClosesAt != nil && !w.ClosesAt.After(*w.OpensAt) {
		return assessment.Assignment{}, ErrInvalidInput
	}
	if w.MaxAttemptsOverride != nil && (*w.MaxAttemptsOverride < 1 || *w.MaxAttemptsOverride > 100) {
		return assessment.Assignment{}, ErrInvalidInput
	}
	return s.writes.CreateAssignment(ctx, a.ID, a.Roles, assessmentID, w)
}
func (s *AssignmentService) List(ctx context.Context, a identity.User, assessmentID string, page, limit int) (assessment.AssignmentPage, error) {
	if !staff(a) {
		return assessment.AssignmentPage{}, ErrForbidden
	}
	assessmentID = strings.TrimSpace(assessmentID)
	if !validUUID(assessmentID) {
		return assessment.AssignmentPage{}, ErrInvalidInput
	}
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}
	return s.reads.ListAssignments(ctx, a.ID, a.Roles, assessmentID, page, limit)
}
func (s *AssignmentService) Status(ctx context.Context, a identity.User, id string, status assessment.AssignmentStatus) (assessment.Assignment, error) {
	if !staff(a) {
		return assessment.Assignment{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	if !validUUID(id) || (status != assessment.AssignmentActive && status != assessment.AssignmentClosed && status != assessment.AssignmentCancelled) {
		return assessment.Assignment{}, ErrInvalidInput
	}
	return s.writes.SetAssignmentStatus(ctx, a.ID, a.Roles, id, status)
}
func (s *AssignmentService) Learner(ctx context.Context, a identity.User, page, limit int) ([]assessment.LearnerAssignment, bool, error) {
	if requireStudent(a) != nil {
		return nil, false, ErrForbidden
	}
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 30
	}
	if limit > 100 {
		limit = 100
	}
	return s.learners.ListLearnerAssignments(ctx, a.ID, page, limit)
}
func (s *AssignmentService) Start(ctx context.Context, a identity.User, id, startKey string) (assessment.Attempt, error) {
	if requireStudent(a) != nil {
		return assessment.Attempt{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	startKey = key(startKey)
	if !validUUID(id) || startKey == "" {
		return assessment.Attempt{}, ErrInvalidInput
	}
	return s.learners.StartAssigned(ctx, a.ID, id, startKey)
}

func (s *AssignmentService) Resume(ctx context.Context, a identity.User, id string) (assessment.Attempt, error) {
	if requireStudent(a) != nil {
		return assessment.Attempt{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	if !validUUID(id) {
		return assessment.Attempt{}, ErrInvalidInput
	}
	return s.learners.ResumeAssigned(ctx, a.ID, id)
}
