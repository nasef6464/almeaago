package application

import (
	"context"
	"net/mail"
	"regexp"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

var directorSchoolUUIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

type DirectorDirectory interface {
	DirectorAssessments(ctx context.Context, schoolID string) (org.DirectorAssessmentWorkspace, error)
	DirectorOverview(
		ctx context.Context,
		schoolID string,
	) (org.DirectorOverview, error)
	ListDirectorStudents(
		ctx context.Context,
		schoolID string,
		query org.DirectorStudentQuery,
	) (org.DirectorStudentPage, error)
	DirectorTeachers(
		ctx context.Context,
		schoolID string,
		query ...org.DirectorTeacherQuery,
	) (org.DirectorTeacherWorkspace, error)
}

func (s *Service) DirectorAcademicAssessments(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) (org.DirectorAssessmentWorkspace, error) {
	if err := s.requireDirectorCapability(ctx, actor, schoolID, org.PermissionSchoolAssessmentsManage, org.ModuleSchoolAssessments); err != nil {
		return org.DirectorAssessmentWorkspace{}, err
	}
	if s.directorDirectory == nil {
		return org.DirectorAssessmentWorkspace{}, ErrForbidden
	}
	return s.directorDirectory.DirectorAssessments(ctx, strings.TrimSpace(schoolID))
}

func (s *Service) DirectorOverview(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) (org.DirectorOverview, error) {
	schoolID = strings.TrimSpace(schoolID)
	if !directorSchoolUUIDPattern.MatchString(schoolID) {
		return org.DirectorOverview{}, ErrInvalidInput
	}
	if err := s.requireDirectorPermission(ctx, actor, schoolID, org.PermissionSchoolOverviewView); err != nil {
		return org.DirectorOverview{}, err
	}
	if s.directorDirectory == nil {
		return org.DirectorOverview{}, ErrForbidden
	}
	return s.directorDirectory.DirectorOverview(ctx, schoolID)
}

func (s *Service) DirectorStudents(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	query org.DirectorStudentQuery,
) (org.DirectorStudentPage, error) {
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.DirectorStudentPage{}, ErrInvalidInput
	}
	if err := s.requireSchoolStudentPermission(ctx, actor, schoolID, org.PermissionSchoolStudentsView); err != nil {
		return org.DirectorStudentPage{}, err
	}
	if s.directorDirectory == nil {
		return org.DirectorStudentPage{}, ErrForbidden
	}

	query.Page = clampPage(query.Page)
	query.Limit = clampDirectorStudentLimit(query.Limit)
	query.Search = strings.TrimSpace(query.Search)
	query.ClassID = strings.TrimSpace(query.ClassID)
	if len(query.Search) > 120 || (query.ClassID != "" && !directorSchoolUUIDPattern.MatchString(query.ClassID)) {
		return org.DirectorStudentPage{}, ErrInvalidInput
	}
	return s.directorDirectory.ListDirectorStudents(ctx, schoolID, query)
}

func (s *Service) DirectorAddStudent(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	input org.DirectorStudentCreate,
) (org.DirectorStudentMutationResult, error) {
	schoolID = strings.TrimSpace(schoolID)
	input.Name = strings.TrimSpace(input.Name)
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	input.ClassID = strings.TrimSpace(input.ClassID)

	if schoolID == "" ||
		len(input.Name) < 2 ||
		len(input.Name) > 120 ||
		!validDirectorEmail(input.Email) ||
		!identity.ValidPassword(input.Password) ||
		input.ClassID == "" {
		return org.DirectorStudentMutationResult{}, ErrInvalidInput
	}
	if err := s.requireDirectorPermission(ctx, actor, schoolID, org.PermissionSchoolStudentsAdd); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	return s.repo.DirectorAddStudent(ctx, actor.ID, schoolID, input)
}

func (s *Service) DirectorMoveStudent(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	studentID string,
	classID string,
) (org.DirectorStudentMutationResult, error) {
	schoolID = strings.TrimSpace(schoolID)
	studentID = strings.TrimSpace(studentID)
	classID = strings.TrimSpace(classID)
	if schoolID == "" || studentID == "" || classID == "" || (actor.HasRole(identity.RoleAdmin) && (!directorSchoolUUIDPattern.MatchString(studentID) || !directorSchoolUUIDPattern.MatchString(classID))) {
		return org.DirectorStudentMutationResult{}, ErrInvalidInput
	}
	if err := s.requireSchoolStudentPermission(ctx, actor, schoolID, org.PermissionSchoolStudentsMoveClass); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	return s.repo.DirectorMoveStudent(ctx, actor.ID, schoolID, studentID, classID)
}

func (s *Service) DirectorUpdateStudentBasic(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	studentID string,
	patch org.DirectorStudentBasicPatch,
) (org.DirectorStudentMutationResult, error) {
	schoolID = strings.TrimSpace(schoolID)
	studentID = strings.TrimSpace(studentID)
	if schoolID == "" || studentID == "" || (patch.Name == nil && patch.Phone == nil) || (actor.HasRole(identity.RoleAdmin) && !directorSchoolUUIDPattern.MatchString(studentID)) {
		return org.DirectorStudentMutationResult{}, ErrInvalidInput
	}
	if patch.Name != nil {
		value := strings.TrimSpace(*patch.Name)
		if len(value) < 2 || len(value) > 120 {
			return org.DirectorStudentMutationResult{}, ErrInvalidInput
		}
		patch.Name = &value
	}
	if patch.Phone != nil {
		value := strings.TrimSpace(*patch.Phone)
		if len(value) > 40 {
			return org.DirectorStudentMutationResult{}, ErrInvalidInput
		}
		patch.Phone = &value
	}
	if err := s.requireSchoolStudentPermission(ctx, actor, schoolID, org.PermissionSchoolStudentsUpdateBasic); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	return s.repo.DirectorUpdateStudentBasic(ctx, actor.ID, schoolID, studentID, patch)
}

func (s *Service) DirectorSetStudentActive(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	studentID string,
	active bool,
) (org.DirectorStudentMutationResult, error) {
	schoolID = strings.TrimSpace(schoolID)
	studentID = strings.TrimSpace(studentID)
	if schoolID == "" || studentID == "" || (actor.HasRole(identity.RoleAdmin) && !directorSchoolUUIDPattern.MatchString(studentID)) {
		return org.DirectorStudentMutationResult{}, ErrInvalidInput
	}
	if err := s.requireSchoolStudentPermission(ctx, actor, schoolID, org.PermissionSchoolStudentsDeactivate); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	return s.repo.DirectorSetStudentActive(ctx, actor.ID, schoolID, studentID, active)
}

func (s *Service) DirectorTeachers(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	query ...org.DirectorTeacherQuery,
) (org.DirectorTeacherWorkspace, error) {
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.DirectorTeacherWorkspace{}, ErrInvalidInput
	}
	if err := s.requireDirectorPermission(ctx, actor, schoolID, org.PermissionSchoolTeachersAssign); err != nil {
		return org.DirectorTeacherWorkspace{}, err
	}
	if s.directorDirectory == nil {
		return org.DirectorTeacherWorkspace{}, ErrForbidden
	}
	return s.directorDirectory.DirectorTeachers(ctx, schoolID, query...)
}

func (s *Service) DirectorOverviewAccess(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) error {
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return ErrInvalidInput
	}
	return s.requireDirectorPermission(ctx, actor, schoolID, org.PermissionSchoolOverviewView)
}

// The platform manager may operate the same scoped student roster as a
// delegated director. Keep all other director endpoints role-restricted.
func (s *Service) requireSchoolStudentPermission(ctx context.Context, actor identity.User, schoolID, permission string) error {
	if !actor.HasRole(identity.RoleAdmin) {
		return s.requireDirectorPermission(ctx, actor, schoolID, permission)
	}
	if actor.Status != "active" || strings.TrimSpace(actor.ID) == "" {
		return ErrForbidden
	}
	if !directorSchoolUUIDPattern.MatchString(schoolID) {
		return ErrInvalidInput
	}
	school, err := s.repo.SchoolByID(ctx, accessOf(actor), schoolID)
	if err != nil {
		return err
	}
	if school.Status != org.SchoolStatusActive {
		return ErrForbidden
	}
	return nil
}

func (s *Service) requireDirectorPermission(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	permission string,
) error {
	if !actor.HasRole(identity.RoleSchoolAdmin) {
		return ErrForbidden
	}
	allowed, err := s.repo.HasSchoolPermission(ctx, actor.ID, schoolID, permission)
	if err != nil {
		return err
	}
	if !allowed {
		return ErrForbidden
	}
	return nil
}

// A school contract module is part of the capability, not merely a UI flag.
// SchoolContexts is assembled from active memberships and active contracts;
// never trust permissions or modules submitted by the browser.
func (s *Service) requireDirectorCapability(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	permission string,
	module org.SchoolModule,
) error {
	schoolID = strings.TrimSpace(schoolID)
	if !directorSchoolUUIDPattern.MatchString(schoolID) || !org.ValidSchoolModule(module) {
		return ErrInvalidInput
	}
	if actor.Status != "active" || !actor.HasRole(identity.RoleSchoolAdmin) || strings.TrimSpace(actor.ID) == "" {
		return ErrForbidden
	}
	contexts, err := s.repo.SchoolContexts(ctx, actor.ID)
	if err != nil {
		return err
	}
	for _, school := range contexts {
		if school.SchoolID != schoolID || school.Role != identity.RoleSchoolAdmin {
			continue
		}
		permissionFound := false
		for _, current := range school.Permissions {
			if current == permission {
				permissionFound = true
				break
			}
		}
		if !permissionFound {
			return ErrForbidden
		}
		for _, current := range school.Modules {
			if current == string(module) {
				return nil
			}
		}
		return ErrForbidden
	}
	return ErrForbidden
}

func validDirectorEmail(value string) bool {
	address, err := mail.ParseAddress(value)
	return err == nil && strings.EqualFold(address.Address, value)
}

func clampDirectorStudentLimit(limit int) int {
	if limit < 1 {
		return 100
	}
	if limit > 500 {
		return 500
	}
	return limit
}
