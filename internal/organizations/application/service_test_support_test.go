package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

type repositoryMock struct {
	lastEligibleStudentsCalled    bool
	lastEligibleStudentsSearch    string
	lastDirectorAssessmentCreate  *org.DirectorAssessmentCreate
	lastDirectorAssessmentSchool  string
	lastDirectorReportSchool      string
	lastDirectorReportAssessment  string
	reportCallCount               int
	learnerListCalls              int
	learnerDetailCalls            int
	definitionCallCount           int
	lastDefinitionSchool          string
	lastDefinitionAssessment      string
	contexts                      []org.SchoolContext
	accessAllowed                 bool
	manageAllowed                 bool
	permissionAllowed             bool
	allowedSchoolID               string
	directorOverview              org.DirectorOverview
	lastDirectorAssessmentsSchool string
	lastDirectorOverviewSchool    string
	lastSchoolQuery               org.SchoolListQuery
	lastClassQuery                org.ClassListQuery
	lastRosterQuery               org.RosterQuery
	createdSchool                 org.SchoolWrite
	updatedSchool                 org.SchoolPatch
	createdClass                  org.ClassWrite
	updatedClass                  org.ClassPatch
	membershipWrite               org.MembershipWrite
	directorQuery                 org.DirectorQuery
	directorWrite                 org.DirectorWrite
	assignmentQuery               org.AssignmentQuery
	assignmentWrite               org.AssignmentWrite
	teacherWorkspace              org.TeacherWorkspace
	parentAuthority               org.ParentAuthority
	lastDirectorStudent           org.DirectorStudentCreate
}

func (m *repositoryMock) DirectorAssessmentEligibleStudents(_ context.Context, _, _, search string, _, _ int) (org.DirectorAssessmentStudentPage, error) {
	m.lastEligibleStudentsCalled = true
	m.lastEligibleStudentsSearch = search
	return org.DirectorAssessmentStudentPage{Items: []org.DirectorAssessmentCandidate{}}, nil
}

func (m *repositoryMock) DirectorCreateAssessment(_ context.Context, _ string, schoolID string, input org.DirectorAssessmentCreate) (org.DirectorAssessmentCreated, error) {
	m.lastDirectorAssessmentCreate = &input
	m.lastDirectorAssessmentSchool = schoolID
	return org.DirectorAssessmentCreated{AssessmentID: "00000000-0000-0000-0000-000000000999", Title: input.Title, ClassID: input.ClassID, TargetScope: input.TargetScope}, nil
}

func (m *repositoryMock) DirectorAssessmentQuestions(_ context.Context, _, _, _, _, _ string, _, _ int) (org.DirectorAssessmentQuestionPage, error) {
	return org.DirectorAssessmentQuestionPage{Items: []org.DirectorAssessmentQuestion{}}, nil
}

func (m *repositoryMock) DirectorAssessmentReport(_ context.Context, _, schoolID, assessmentID string) (org.DirectorAssessmentReport, error) {
	m.lastDirectorReportSchool = schoolID
	m.lastDirectorReportAssessment = assessmentID
	m.reportCallCount++
	var result org.DirectorAssessmentReport
	result.Audience.Targeted = 3
	return result, nil
}

func (m *repositoryMock) DirectorAssessmentLearners(_ context.Context, _, _, _ string, query org.DirectorAssessmentLearnerQuery) (org.DirectorAssessmentLearnerPage, error) {
	m.learnerListCalls++
	return org.DirectorAssessmentLearnerPage{Learners: []org.DirectorAssessmentLearner{}}, nil
}

func (m *repositoryMock) DirectorAssessmentLearnerResult(_ context.Context, _, _, _, attemptID string) (org.DirectorAssessmentLearnerResult, error) {
	m.learnerDetailCalls++
	var detail org.DirectorAssessmentLearnerResult
	detail.Result.ID = attemptID
	return detail, nil
}

func (m *repositoryMock) DirectorAssessmentDefinition(_ context.Context, _, schoolID, assessmentID string) (org.DirectorAssessmentDefinition, error) {
	m.definitionCallCount++
	m.lastDefinitionSchool = schoolID
	m.lastDefinitionAssessment = assessmentID
	maxAttempts := 3
	return org.DirectorAssessmentDefinition{
		AssessmentID: assessmentID, Title: "اختبار مركزي", IsPublished: true,
		CanManage: true, CanClone: false, CanEditContent: false,
		TargetScope: "classes", ClassIDs: []string{"00000000-0000-0000-0000-000000000404", "00000000-0000-0000-0000-000000000405"},
		StudentIDs: []string{}, QuestionIDs: []string{"00000000-0000-0000-0000-000000000303"},
		QuestionVersions: []int{1}, Settings: org.DirectorAssessmentSettings{MaxAttempts: &maxAttempts},
	}, nil
}

func (m *repositoryMock) ParentAuthority(_ context.Context, _ string) (org.ParentAuthority, error) {
	return m.parentAuthority, nil
}

func (m *repositoryMock) ParentAuthorities(_ context.Context, parentIDs []string) (map[string]org.ParentAuthority, error) {
	out := make(map[string]org.ParentAuthority, len(parentIDs))
	for _, parentID := range parentIDs {
		out[parentID] = m.parentAuthority
	}
	return out, nil
}

func (m *repositoryMock) TeacherWorkspace(_ context.Context, _ string) (org.TeacherWorkspace, error) {
	return m.teacherWorkspace, nil
}

func (m *repositoryMock) SchoolContexts(
	_ context.Context,
	_ string,
) ([]org.SchoolContext, error) {
	return append([]org.SchoolContext(nil), m.contexts...), nil
}

func (m *repositoryMock) ListSchools(_ context.Context, _ org.AccessContext, query org.SchoolListQuery) (org.SchoolPage, error) {
	m.lastSchoolQuery = query
	return org.SchoolPage{Page: query.Page, Limit: query.Limit}, nil
}

func (m *repositoryMock) SchoolByID(_ context.Context, _ org.AccessContext, schoolID string) (org.School, error) {
	return org.School{ID: schoolID, Status: org.SchoolStatusActive}, nil
}

func (m *repositoryMock) CreateSchool(_ context.Context, _ string, write org.SchoolWrite) (org.School, error) {
	m.createdSchool = write
	return org.School{ID: "school-1", Code: write.Code, Name: write.Name, Status: write.Status, Metadata: write.Metadata}, nil
}

func (m *repositoryMock) UpdateSchool(_ context.Context, _ string, schoolID string, patch org.SchoolPatch) (org.School, error) {
	m.updatedSchool = patch
	return org.School{ID: schoolID, Status: org.SchoolStatusActive}, nil
}

func (m *repositoryMock) ArchiveSchool(_ context.Context, _ string, schoolID string) (org.School, error) {
	return org.School{ID: schoolID, Status: org.SchoolStatusArchived}, nil
}

func (m *repositoryMock) ListClasses(_ context.Context, _ org.AccessContext, _ string, query org.ClassListQuery) (org.ClassPage, error) {
	m.lastClassQuery = query
	return org.ClassPage{Page: query.Page, Limit: query.Limit}, nil
}

func (m *repositoryMock) CreateClass(_ context.Context, _ string, schoolID string, write org.ClassWrite) (org.Class, error) {
	m.createdClass = write
	return org.Class{ID: "class-1", SchoolID: schoolID, Code: write.Code, Name: write.Name, Status: write.Status, Metadata: write.Metadata}, nil
}

func (m *repositoryMock) UpdateClass(_ context.Context, _ string, schoolID, classID string, patch org.ClassPatch) (org.Class, error) {
	m.updatedClass = patch
	return org.Class{ID: classID, SchoolID: schoolID, Status: org.ClassStatusActive}, nil
}

func (m *repositoryMock) ArchiveClass(_ context.Context, _ string, schoolID, classID string) (org.Class, error) {
	return org.Class{ID: classID, SchoolID: schoolID, Status: org.ClassStatusArchived}, nil
}

func (m *repositoryMock) Roster(_ context.Context, _ org.AccessContext, _ string, query org.RosterQuery) (org.RosterPage, error) {
	m.lastRosterQuery = query
	return org.RosterPage{Page: query.Page, Limit: query.Limit}, nil
}

func (*repositoryMock) SupervisorMoveStudent(context.Context, string, string, string, org.SupervisorClassMove) (bool, error) {
	return false, org.ErrForbidden
}

func (m *repositoryMock) UpsertMembership(
	_ context.Context,
	_ string,
	schoolID string,
	write org.MembershipWrite,
) (org.SchoolMembership, error) {
	m.membershipWrite = write
	return org.SchoolMembership{
		ID:       "membership-1",
		SchoolID: schoolID,
		UserID:   write.UserID,
		Role:     write.Role,
		Status:   write.Status,
	}, nil
}

func (m *repositoryMock) ListDirectors(
	_ context.Context,
	_ string,
	query org.DirectorQuery,
) (org.DirectorPage, error) {
	m.directorQuery = query
	return org.DirectorPage{Page: query.Page, Limit: query.Limit}, nil
}

func (m *repositoryMock) UpsertDirector(
	_ context.Context,
	_ string,
	schoolID string,
	write org.DirectorWrite,
) (org.DirectorRecord, error) {
	m.directorWrite = write
	return org.DirectorRecord{
		Membership: org.SchoolMembership{
			ID:          "director-membership-1",
			SchoolID:    schoolID,
			UserID:      write.UserID,
			Role:        identity.RoleSchoolAdmin,
			Status:      write.Status,
			Permissions: append([]string(nil), write.Permissions...),
		},
	}, nil
}

func (m *repositoryMock) ListAssignments(
	_ context.Context,
	_ org.AccessContext,
	_ string,
	query org.AssignmentQuery,
) (org.AssignmentPage, error) {
	m.assignmentQuery = query
	return org.AssignmentPage{Page: query.Page, Limit: query.Limit}, nil
}

func (m *repositoryMock) UpsertAssignment(
	_ context.Context,
	_ string,
	schoolID string,
	write org.AssignmentWrite,
) (org.TeachingAssignment, error) {
	m.assignmentWrite = write
	return org.TeachingAssignment{
		ID:        "assignment-1",
		SchoolID:  schoolID,
		TeacherID: write.TeacherID,
		ClassID:   write.ClassID,
		SubjectID: write.SubjectID,
		Status:    write.Status,
	}, nil
}

func (m *repositoryMock) DirectorAddStudent(
	_ context.Context,
	_ string,
	_ string,
	write org.DirectorStudentCreate,
) (org.DirectorStudentMutationResult, error) {
	m.lastDirectorStudent = write
	return org.DirectorStudentMutationResult{
		Student: org.DirectorStudent{
			StudentID: "student-1",
			Name:      write.Name,
			Email:     write.Email,
			Active:    true,
			ClassID:   write.ClassID,
		},
		Created: true,
	}, nil
}

func (m *repositoryMock) ReissueGeneratedStudentPassword(
	_ context.Context, _, _, studentID, _, _ string,
) (org.GeneratedPasswordReissueResult, error) {
	return org.GeneratedPasswordReissueResult{
		Student:         org.DirectorStudent{StudentID: studentID, Active: true},
		CredentialState: org.CredentialGeneratedIssued,
	}, nil
}

func (m *repositoryMock) AckGeneratedStudentPassword(
	_ context.Context, _, _, _, _ string,
) (string, error) {
	return org.CredentialGeneratedDelivered, nil
}

func (m *repositoryMock) DirectorMoveStudent(
	_ context.Context,
	_ string,
	_ string,
	studentID string,
	classID string,
) (org.DirectorStudentMutationResult, error) {
	return org.DirectorStudentMutationResult{
		Student: org.DirectorStudent{
			StudentID: studentID,
			Active:    true,
			ClassID:   classID,
		},
	}, nil
}

func (m *repositoryMock) DirectorUpdateStudentBasic(
	_ context.Context,
	_ string,
	_ string,
	studentID string,
	patch org.DirectorStudentBasicPatch,
) (org.DirectorStudentMutationResult, error) {
	name := "Student"
	if patch.Name != nil {
		name = *patch.Name
	}
	return org.DirectorStudentMutationResult{
		Student: org.DirectorStudent{StudentID: studentID, Name: name, Active: true},
	}, nil
}

func (m *repositoryMock) DirectorSetStudentActive(
	_ context.Context,
	_ string,
	_ string,
	studentID string,
	active bool,
) (org.DirectorStudentMutationResult, error) {
	return org.DirectorStudentMutationResult{
		Student: org.DirectorStudent{StudentID: studentID, Active: active},
	}, nil
}

func (m *repositoryMock) ListDirectorStudents(
	_ context.Context,
	_ string,
	query org.DirectorStudentQuery,
) (org.DirectorStudentPage, error) {
	return org.DirectorStudentPage{Page: query.Page, Limit: query.Limit}, nil
}

func (m *repositoryMock) DirectorTeachers(
	context.Context,
	string,
	...org.DirectorTeacherQuery,
) (org.DirectorTeacherWorkspace, error) {
	return org.DirectorTeacherWorkspace{}, nil
}

func (m *repositoryMock) DirectorOverview(_ context.Context, schoolID string) (org.DirectorOverview, error) {
	m.lastDirectorOverviewSchool = schoolID
	return m.directorOverview, nil
}

func (m *repositoryMock) DirectorAssessments(_ context.Context, schoolID string) (org.DirectorAssessmentWorkspace, error) {
	m.lastDirectorAssessmentsSchool = schoolID
	return org.DirectorAssessmentWorkspace{Assessments: []org.SchoolDirectorAssessment{}, Classes: []org.DirectorOverviewClass{}}, nil
}

func (m *repositoryMock) CanAccessSchool(context.Context, org.AccessContext, string) (bool, error) {
	return m.accessAllowed, nil
}

func (m *repositoryMock) CanManageSchool(context.Context, string, string) (bool, error) {
	return m.manageAllowed, nil
}

func (m *repositoryMock) HasSchoolPermission(_ context.Context, _ string, schoolID string, _ string) (bool, error) {
	return m.permissionAllowed && (m.allowedSchoolID == "" || m.allowedSchoolID == schoolID), nil
}

func actor(id string, role identity.Role) identity.User {
	return identity.User{ID: id, Status: "active", Roles: []identity.Role{role}}
}

func TestTeacherWorkspaceRequiresTeacherRole(t *testing.T) {
	service := NewService(&repositoryMock{})
	if _, err := service.TeacherWorkspace(context.Background(), actor("admin-1", identity.RoleAdmin)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
}

func TestTeacherWorkspaceDelegatesTeacherIdentity(t *testing.T) {
	repo := &repositoryMock{teacherWorkspace: org.TeacherWorkspace{
		Schools: []org.TeacherWorkspaceSchool{{SchoolID: "school-1"}},
	}}
	service := NewService(repo)
	workspace, err := service.TeacherWorkspace(context.Background(), actor("teacher-1", identity.RoleTeacher))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(workspace.Schools) != 1 || workspace.Schools[0].SchoolID != "school-1" {
		t.Fatalf("unexpected workspace: %#v", workspace)
	}
}

func TestParentAuthorityRequiresParentRole(t *testing.T) {
	service := NewService(&repositoryMock{})
	if _, err := service.ParentAuthority(context.Background(), actor("teacher-1", identity.RoleTeacher)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
}

func TestParentAuthorityDelegatesCanonicalRelationshipRead(t *testing.T) {
	repo := &repositoryMock{parentAuthority: org.ParentAuthority{
		Relationships: []org.ParentStudentRelationship{{StudentID: "student-1", Status: "active"}},
	}}
	service := NewService(repo)
	authority, err := service.ParentAuthority(context.Background(), actor("parent-1", identity.RoleParent))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(authority.Relationships) != 1 || authority.Relationships[0].StudentID != "student-1" {
		t.Fatalf("unexpected authority: %#v", authority)
	}
}

type platformTrainerResolverStub struct {
	active bool
	err    error
}

func (s platformTrainerResolverStub) HasActiveTrainerScope(context.Context, string) (bool, error) {
	return s.active, s.err
}

func TestTeacherWorkspaceResolvesPlatformTrainerPersonaFromContent(t *testing.T) {
	repo := &repositoryMock{teacherWorkspace: org.TeacherWorkspace{
		Schools: []org.TeacherWorkspaceSchool{},
	}}
	service := NewServiceWithOptions(repo, ServiceOptions{
		PlatformTrainerResolver: platformTrainerResolverStub{active: true},
	})
	workspace, err := service.TeacherWorkspace(context.Background(), actor("teacher-1", identity.RoleTeacher))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !workspace.PlatformTrainer {
		t.Fatalf("expected canonical Content trainer persona: %#v", workspace)
	}
}

func (m *repositoryMock) ListSupervisorPlacements(_ context.Context, _ string, page, limit int) (org.SupervisorPlacementPage, error) {
	return org.SupervisorPlacementPage{Page: page, Limit: limit}, nil
}
func (m *repositoryMock) SetSupervisorPlacement(_ context.Context, _, _, user string, input org.SupervisorPlacementWrite) (org.SupervisorPlacement, error) {
	return org.SupervisorPlacement{UserID: user, Scope: input.Scope, ClassIDs: input.ClassIDs}, nil
}

func (m *repositoryMock) SupervisorEnrollmentQuota(context.Context, string, string) (org.SupervisorEnrollmentQuota, error) {
	return org.SupervisorEnrollmentQuota{}, nil
}

func (r *repositoryMock) SchoolPortfolio(_ context.Context, q org.SchoolPortfolioQuery) (org.SchoolPortfolioPage, error) {
	return org.SchoolPortfolioPage{Page: q.Page, Limit: q.Limit}, nil
}
func (r *repositoryMock) SchoolPortfolioSummary(context.Context) (org.SchoolPortfolioSummary, error) {
	return org.SchoolPortfolioSummary{}, nil
}
