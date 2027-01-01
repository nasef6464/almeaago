package application

import (
	"context"

	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// The organizations repository port is split by capability so a future consumer
// can depend on only the operations it uses. Repository remains the composite
// used by the existing service and keeps all current implementations compatible.

type DirectorAssessmentStore interface {
	DirectorCreateAssessment(ctx context.Context, actorUserID, schoolID string, input org.DirectorAssessmentCreate) (org.DirectorAssessmentCreated, error)
	DirectorAssessmentDefinition(ctx context.Context, actorUserID, schoolID, assessmentID string) (org.DirectorAssessmentDefinition, error)
	DirectorAssessmentQuestions(ctx context.Context, actorUserID, schoolID, pathID, subjectID, search string, page, limit int) (org.DirectorAssessmentQuestionPage, error)
	DirectorAssessmentEligibleStudents(ctx context.Context, actorUserID, schoolID, search string, page, limit int) (org.DirectorAssessmentStudentPage, error)
	DirectorAssessmentReport(ctx context.Context, actorUserID, schoolID, assessmentID string) (org.DirectorAssessmentReport, error)
	DirectorAssessmentLearners(ctx context.Context, actorUserID, schoolID, assessmentID string, query org.DirectorAssessmentLearnerQuery) (org.DirectorAssessmentLearnerPage, error)
	DirectorAssessmentLearnerResult(ctx context.Context, actorUserID, schoolID, assessmentID, attemptID string) (org.DirectorAssessmentLearnerResult, error)
}

type SchoolDirectoryStore interface {
	SchoolContexts(ctx context.Context, userID string) ([]org.SchoolContext, error)
	TeacherWorkspace(ctx context.Context, userID string) (org.TeacherWorkspace, error)
	ParentAuthority(ctx context.Context, parentUserID string) (org.ParentAuthority, error)
	ParentAuthorities(ctx context.Context, parentUserIDs []string) (map[string]org.ParentAuthority, error)
}

type SchoolPortfolioStore interface {
	SchoolPortfolio(context.Context, org.SchoolPortfolioQuery) (org.SchoolPortfolioPage, error)
	SchoolPortfolioSummary(context.Context) (org.SchoolPortfolioSummary, error)
}

type SchoolStore interface {
	ListSchools(ctx context.Context, access org.AccessContext, query org.SchoolListQuery) (org.SchoolPage, error)
	SchoolByID(ctx context.Context, access org.AccessContext, schoolID string) (org.School, error)
	CreateSchool(ctx context.Context, actorUserID string, write org.SchoolWrite) (org.School, error)
	UpdateSchool(ctx context.Context, actorUserID, schoolID string, patch org.SchoolPatch) (org.School, error)
	ArchiveSchool(ctx context.Context, actorUserID, schoolID string) (org.School, error)
}

type ClassStore interface {
	ListClasses(ctx context.Context, access org.AccessContext, schoolID string, query org.ClassListQuery) (org.ClassPage, error)
	CreateClass(ctx context.Context, actorUserID, schoolID string, write org.ClassWrite) (org.Class, error)
	UpdateClass(ctx context.Context, actorUserID, schoolID, classID string, patch org.ClassPatch) (org.Class, error)
	ArchiveClass(ctx context.Context, actorUserID, schoolID, classID string) (org.Class, error)
}

type RosterStore interface {
	Roster(ctx context.Context, access org.AccessContext, schoolID string, query org.RosterQuery) (org.RosterPage, error)
	SupervisorMoveStudent(ctx context.Context, actorID, schoolID, studentID string, move org.SupervisorClassMove) (bool, error)
}

type MembershipStore interface {
	UpsertMembership(ctx context.Context, actorUserID, schoolID string, write org.MembershipWrite) (org.SchoolMembership, error)
}

type DirectorDirectoryStore interface {
	ListDirectors(ctx context.Context, schoolID string, query org.DirectorQuery) (org.DirectorPage, error)
	UpsertDirector(ctx context.Context, actorUserID, schoolID string, write org.DirectorWrite) (org.DirectorRecord, error)
}

type TeachingAssignmentStore interface {
	ListAssignments(ctx context.Context, access org.AccessContext, schoolID string, query org.AssignmentQuery) (org.AssignmentPage, error)
	UpsertAssignment(ctx context.Context, actorUserID, schoolID string, write org.AssignmentWrite) (org.TeachingAssignment, error)
}

type DirectorStudentStore interface {
	DirectorAddStudent(ctx context.Context, actorUserID, schoolID string, write org.DirectorStudentCreate) (org.DirectorStudentMutationResult, error)
	DirectorMoveStudent(ctx context.Context, actorUserID, schoolID, studentID, classID string) (org.DirectorStudentMutationResult, error)
	DirectorUpdateStudentBasic(ctx context.Context, actorUserID, schoolID, studentID string, patch org.DirectorStudentBasicPatch) (org.DirectorStudentMutationResult, error)
	DirectorSetStudentActive(ctx context.Context, actorUserID, schoolID, studentID string, active bool) (org.DirectorStudentMutationResult, error)
	ReissueGeneratedStudentPassword(ctx context.Context, actorUserID, schoolID, studentID, operationID, newPassword string) (org.GeneratedPasswordReissueResult, error)
	AckGeneratedStudentPassword(ctx context.Context, actorUserID, schoolID, studentID, operationID string) (string, error)
}

type SchoolAccessStore interface {
	CanAccessSchool(ctx context.Context, access org.AccessContext, schoolID string) (bool, error)
	CanManageSchool(ctx context.Context, userID, schoolID string) (bool, error)
	HasSchoolPermission(ctx context.Context, userID, schoolID, permission string) (bool, error)
}

type SupervisorPlacementStore interface {
	SupervisorEnrollmentQuota(ctx context.Context, schoolID, userID string) (org.SupervisorEnrollmentQuota, error)
	ListSupervisorPlacements(ctx context.Context, schoolID string, page, limit int) (org.SupervisorPlacementPage, error)
	SetSupervisorPlacement(ctx context.Context, actorID, schoolID, userID string, input org.SupervisorPlacementWrite) (org.SupervisorPlacement, error)
}

type Repository interface {
	SchoolPortfolioStore
	SupervisorPlacementStore
	DirectorAssessmentStore
	SchoolDirectoryStore
	SchoolStore
	ClassStore
	RosterStore
	MembershipStore
	DirectorDirectoryStore
	TeachingAssignmentStore
	DirectorStudentStore
	SchoolAccessStore
}
