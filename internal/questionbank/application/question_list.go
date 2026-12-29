package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (s *Service) prepareTeacherListScope(
	ctx context.Context,
	actor identity.User,
	query *question.ListQuery,
) error {
	if !actor.HasRole(identity.RoleTeacher) || actor.HasRole(identity.RoleAdmin) {
		return nil
	}
	if query.PathID == "" || query.SubjectID == "" {
		return nil
	}
	if err := s.requireAuthorScope(ctx, actor, query.PathID, query.SubjectID); err != nil {
		return err
	}
	query.TeacherScopePrevalidated = true
	return nil
}

func (s *Service) StaffList(ctx context.Context, actor identity.User, query question.ListQuery) (question.QuestionPage, error) {
	if query.CollectionID != "" && !actor.HasRole(identity.RoleAdmin) && !query.TeacherPicker {
		return question.QuestionPage{}, ErrForbidden
	}
	isSchoolStaff := actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor)
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) && !isSchoolStaff {
		return question.QuestionPage{}, ErrForbidden
	}
	if query.IncludeOptions && (query.TeacherPicker || (!actor.HasRole(identity.RoleAdmin) && (!actor.HasRole(identity.RoleTeacher) || query.PathID == "" || query.SubjectID == "" || query.OwnerSchoolID != ""))) {
		return question.QuestionPage{}, ErrForbidden
	}
	if query.TeacherPicker && !actor.HasRole(identity.RoleAdmin) && query.Limit > 50 {
		query.Limit = 50
	}
	if err := normalizeListQuery(&query); err != nil {
		return question.QuestionPage{}, err
	}
	if query.TeacherPicker && !actor.HasRole(identity.RoleAdmin) {
		return s.assessmentPicker(ctx, actor, query)
	}
	switch {
	case actor.HasRole(identity.RoleAdmin):
		// full access with optional filters including OwnerSchoolID
	case query.OwnerSchoolID != "" && isSchoolStaff:
		if err := s.requireSchoolScope(ctx, actor, query.OwnerSchoolID); err != nil {
			return question.QuestionPage{}, err
		}
	case actor.HasRole(identity.RoleTeacher):
		query.TeacherScopeUserID = actor.ID
		if err := s.prepareTeacherListScope(ctx, actor, &query); err != nil {
			return question.QuestionPage{}, err
		}
	default:
		return question.QuestionPage{}, ErrForbidden
	}
	if query.IncludeOptions && !actor.HasRole(identity.RoleAdmin) {
		if !query.TeacherScopePrevalidated {
			return question.QuestionPage{}, ErrForbidden
		}
		mayReview, err := s.canReview(ctx, actor.ID, query.PathID, query.SubjectID)
		if err != nil {
			return question.QuestionPage{}, err
		}
		query.OptionViewerTeacherID, query.OptionViewerMayReview = actor.ID, mayReview
	}
	return s.repo.List(ctx, query)
}

type schoolAssessmentPickerAuthorizer interface {
	CanPickSchoolAssessmentQuestions(context.Context, string, string, string, string, string) (bool, error)
}

func (s *Service) assessmentPicker(ctx context.Context, actor identity.User, query question.ListQuery) (question.QuestionPage, error) {
	if query.PathID == "" || query.SubjectID == "" {
		return question.QuestionPage{}, ErrForbidden
	}
	query.AssessmentPickerSurface = strings.TrimSpace(query.AssessmentPickerSurface)
	if query.AssessmentPickerSurface == "" {
		query.AssessmentPickerSurface = "tests"
	}
	switch query.AssessmentPickerSurface {
	case "tests", "training", "mocks":
	default:
		return question.QuestionPage{}, ErrInvalidInput
	}
	if query.Page > 10000 {
		return question.QuestionPage{}, ErrInvalidInput
	}
	query.WorkflowStatus = question.WorkflowApproved
	query.AssessmentPickerVisibleOnly = true
	query.TeacherScopeUserID = ""
	if query.Limit > 50 {
		query.Limit = 50
	}
	if query.OwnerSchoolID == "" {
		// The existing personal/platform teacher picker is unchanged. Named
		// banks are now supported but must be visible on the requested surface.
		if !actor.HasRole(identity.RoleTeacher) {
			return question.QuestionPage{}, ErrForbidden
		}
		if err := s.requireAuthorScope(ctx, actor, query.PathID, query.SubjectID); err != nil {
			return question.QuestionPage{}, err
		}
		query.TeacherPickerUserID = actor.ID
	} else {
		authorizer, ok := s.repo.(schoolAssessmentPickerAuthorizer)
		if !ok {
			return question.QuestionPage{}, ErrForbidden
		}
		authorized := false
		for _, role := range []identity.Role{identity.RoleSchoolAdmin, identity.RoleSupervisor, identity.RoleTeacher} {
			if !actor.HasRole(role) {
				continue
			}
			allowed, err := authorizer.CanPickSchoolAssessmentQuestions(ctx, actor.ID, query.OwnerSchoolID, query.PathID, query.SubjectID, string(role))
			if err != nil {
				return question.QuestionPage{}, err
			}
			if !allowed {
				continue
			}
			authorized = true
			if role == identity.RoleTeacher {
				query.TeacherPickerUserID = actor.ID
			}
			break
		}
		if !authorized {
			return question.QuestionPage{}, ErrForbidden
		}
	}
	return s.repo.List(ctx, query)
}

func (s *Service) Coverage(ctx context.Context, actor identity.User, query question.CoverageQuery) (question.Coverage, error) {
	if query.CollectionID != "" && !actor.HasRole(identity.RoleAdmin) {
		return question.Coverage{}, ErrForbidden
	}
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) {
		return question.Coverage{}, ErrForbidden
	}
	if err := normalizeListQuery(&query.ListQuery); err != nil {
		return question.Coverage{}, err
	}
	if query.SkillPage == 0 {
		query.SkillPage = 1
	}
	if query.SkillLimit == 0 {
		query.SkillLimit = 100
	}
	if query.SkillPage < 1 || query.SkillLimit < 1 || query.SkillLimit > 100 {
		return question.Coverage{}, ErrInvalidInput
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		query.TeacherScopeUserID = actor.ID
	}
	if err := s.prepareTeacherListScope(ctx, actor, &query.ListQuery); err != nil {
		return question.Coverage{}, err
	}
	return s.repo.Coverage(ctx, query)
}

func normalizeListQuery(query *question.ListQuery) error {
	if query.Page == 0 {
		query.Page = 1
	}
	if query.Limit == 0 {
		query.Limit = 80
	}
	query.Search = strings.TrimSpace(query.Search)
	query.PathID = strings.TrimSpace(query.PathID)
	query.SubjectID = strings.TrimSpace(query.SubjectID)
	query.MainSkillID = strings.TrimSpace(query.MainSkillID)
	query.Difficulty = strings.TrimSpace(query.Difficulty)
	query.ExamType = strings.TrimSpace(query.ExamType)
	query.Source = strings.TrimSpace(query.Source)
	query.OwnerSchoolID = strings.TrimSpace(query.OwnerSchoolID)
	query.CollectionID = strings.TrimSpace(query.CollectionID)

	if query.Page < 1 || query.Limit < 1 || query.Limit > 100 || len(query.Search) > 200 ||
		len(query.Difficulty) > 64 || len(query.ExamType) > 64 || len(query.Source) > 64 ||
		len(query.SkillIDs) > 20 {
		return ErrInvalidInput
	}
	for _, value := range []string{query.PathID, query.SubjectID, query.MainSkillID, query.OwnerSchoolID, query.CollectionID} {
		if value != "" && !validUUID(value) {
			return ErrInvalidInput
		}
	}
	for i := range query.SkillIDs {
		query.SkillIDs[i] = strings.TrimSpace(query.SkillIDs[i])
		if !validUUID(query.SkillIDs[i]) {
			return ErrInvalidInput
		}
	}
	if query.QuestionType != "" && !question.ValidQuestionType(query.QuestionType) {
		return ErrInvalidInput
	}
	if query.WorkflowStatus != "" && !question.ValidWorkflowStatus(query.WorkflowStatus) {
		return ErrInvalidInput
	}
	if query.Year != nil && (*query.Year < 1900 || *query.Year > 2200) {
		return ErrInvalidInput
	}
	return nil
}
