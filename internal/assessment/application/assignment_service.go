package application

import (
	"context"
	"strings"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type AssignmentRepository interface {
	CreateAssignment(context.Context, string, []identity.Role, string, assessment.AssignmentWrite) (assessment.Assignment, error)
	ListAssignments(context.Context, string, []identity.Role, string, int, int) (assessment.AssignmentPage, error)
	SetAssignmentStatus(context.Context, string, []identity.Role, string, assessment.AssignmentStatus) (assessment.Assignment, error)
	ListLearnerAssignments(context.Context, string, int, int) ([]assessment.LearnerAssignment, bool, error)
	StartAssigned(context.Context, string, string, string) (assessment.Attempt, error)
	AssignmentResultSummary(context.Context, string, []identity.Role, string) (assessment.AssignmentResultSummary, error)
	AssessmentResultSummary(context.Context, string, []identity.Role, string) (assessment.AssignmentResultSummary, error)
	AssessmentResultSummaries(context.Context, string, []identity.Role, []string) ([]assessment.AssignmentResultSummary, error)
	AssessmentResultStudents(context.Context, string, []identity.Role, string, int, int) (assessment.AssignmentResultStudentPage, error)
}
type AssignmentService struct{ repo AssignmentRepository }

func NewAssignmentService(r AssignmentRepository) *AssignmentService {
	return &AssignmentService{repo: r}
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
	w.SupervisorMessage = strings.TrimSpace(w.SupervisorMessage)
	if !validUUID(assessmentID) || !validUUID(w.SchoolID) || len(w.SupervisorMessage) > 1000 || len(w.UserIDs) > 500 || len(w.ClassIDs) > 100 || len(w.UserIDs)+len(w.ClassIDs) == 0 {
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
	return s.repo.CreateAssignment(ctx, a.ID, a.Roles, assessmentID, w)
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
	return s.repo.ListAssignments(ctx, a.ID, a.Roles, assessmentID, page, limit)
}
func (s *AssignmentService) Status(ctx context.Context, a identity.User, id string, status assessment.AssignmentStatus) (assessment.Assignment, error) {
	if !staff(a) {
		return assessment.Assignment{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	if !validUUID(id) || (status != assessment.AssignmentActive && status != assessment.AssignmentClosed && status != assessment.AssignmentCancelled) {
		return assessment.Assignment{}, ErrInvalidInput
	}
	return s.repo.SetAssignmentStatus(ctx, a.ID, a.Roles, id, status)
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
	return s.repo.ListLearnerAssignments(ctx, a.ID, page, limit)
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
	return s.repo.StartAssigned(ctx, a.ID, id, startKey)
}

func (s *AssignmentService) Results(ctx context.Context, a identity.User, assignmentID string) (assessment.AssignmentResultSummary, error) {
	if !staff(a) {
		return assessment.AssignmentResultSummary{}, ErrForbidden
	}
	assignmentID = strings.TrimSpace(assignmentID)
	if !validUUID(assignmentID) {
		return assessment.AssignmentResultSummary{}, ErrInvalidInput
	}
	return s.repo.AssignmentResultSummary(ctx, a.ID, a.Roles, assignmentID)
}

func (s *AssignmentService) AssessmentResults(ctx context.Context, a identity.User, assessmentID string) (assessment.AssignmentResultSummary, error) {
	if !staff(a) {
		return assessment.AssignmentResultSummary{}, ErrForbidden
	}
	assessmentID = strings.TrimSpace(assessmentID)
	if !validUUID(assessmentID) {
		return assessment.AssignmentResultSummary{}, ErrInvalidInput
	}
	return s.repo.AssessmentResultSummary(ctx, a.ID, a.Roles, assessmentID)
}

// ResultSummaries is the bounded batch form behind staff cards: at most one
// page of assessment IDs per request.
func (s *AssignmentService) ResultSummaries(ctx context.Context, a identity.User, assessmentIDs []string) ([]assessment.AssignmentResultSummary, error) {
	if !staff(a) {
		return nil, ErrForbidden
	}
	if len(assessmentIDs) == 0 || len(assessmentIDs) > 100 {
		return nil, ErrInvalidInput
	}
	seen := map[string]bool{}
	ids := make([]string, 0, len(assessmentIDs))
	for _, id := range assessmentIDs {
		id = strings.TrimSpace(id)
		if !validUUID(id) {
			return nil, ErrInvalidInput
		}
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	return s.repo.AssessmentResultSummaries(ctx, a.ID, a.Roles, ids)
}

// ResultStudents is the bounded per-student reflection page behind the
// staff analysis view, scoped in the repository to the actor's classes.
func (s *AssignmentService) ResultStudents(ctx context.Context, a identity.User, assessmentID string, page, limit int) (assessment.AssignmentResultStudentPage, error) {
	if !staff(a) {
		return assessment.AssignmentResultStudentPage{}, ErrForbidden
	}
	assessmentID = strings.TrimSpace(assessmentID)
	if !validUUID(assessmentID) {
		return assessment.AssignmentResultStudentPage{}, ErrInvalidInput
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
	return s.repo.AssessmentResultStudents(ctx, a.ID, a.Roles, assessmentID, page, limit)
}
