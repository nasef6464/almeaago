package application

import (
	"context"
	"encoding/json"
	"strings"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func (s *Service) CreateCourse(ctx context.Context, actor identity.User, input CourseInput) (content.Course, error) {
	write, err := normalizeCourse(actor, input)
	if err != nil {
		return content.Course{}, err
	}
	if err := s.requireAuthorGrant(ctx, actor, write.PathID, write.SubjectID, coursesGrant); err != nil {
		return content.Course{}, err
	}
	if !actor.HasRole(identity.RoleAdmin) {
		write.RevenueSharePercentage = nil
	}
	if err := s.validateTeacherWriteScope(ctx, write.PathID, write.SubjectID, write.OwnerType, write.OwnerUserID, write.AssignedTeacherID); err != nil {
		return content.Course{}, err
	}
	return s.repo.CreateCourse(ctx, actor.ID, write)
}

func (s *Service) UpdateCourse(ctx context.Context, actor identity.User, courseID string, input UpdateCourseInput) (content.Course, error) {
	courseID = strings.TrimSpace(courseID)
	if courseID == "" || input.ExpectedRevision < 1 {
		return content.Course{}, ErrInvalidInput
	}
	current, err := s.repo.GetCourse(ctx, courseID)
	if err != nil {
		return content.Course{}, err
	}
	if !canEdit(actor, current.OwnerType, current.OwnerUserID, current.AssignedTeacherID) {
		return content.Course{}, ErrForbidden
	}
	if err := s.requireAuthorGrant(ctx, actor, current.PathID, current.SubjectID, coursesGrant); err != nil {
		return content.Course{}, err
	}
	if current.WorkflowStatus == content.WorkflowApproved || current.WorkflowStatus == content.WorkflowArchived {
		return content.Course{}, ErrWorkflow
	}
	write, err := normalizeCourse(actor, input.CourseInput)
	if err != nil {
		return content.Course{}, err
	}
	if err := s.requireAuthorGrant(ctx, actor, write.PathID, write.SubjectID, coursesGrant); err != nil {
		return content.Course{}, err
	}
	if !actor.HasRole(identity.RoleAdmin) {
		write.OwnerType, write.OwnerUserID, write.OwnerSchoolID, write.AssignedTeacherID = current.OwnerType, current.OwnerUserID, current.OwnerSchoolID, current.AssignedTeacherID
		write.RevenueSharePercentage = current.RevenueSharePercentage
	}
	if err := s.validateTeacherWriteScope(ctx, write.PathID, write.SubjectID, write.OwnerType, write.OwnerUserID, write.AssignedTeacherID); err != nil {
		return content.Course{}, err
	}
	return s.repo.UpdateCourse(ctx, actor.ID, courseID, input.ExpectedRevision, write)
}

func (s *Service) SetCourseWorkflow(ctx context.Context, actor identity.User, courseID string, input WorkflowInput) (content.Course, error) {
	result, err := s.SetCourseWorkflowResult(ctx, actor, courseID, input)
	return result.Course, err
}

func (s *Service) SetCourseWorkflowResult(ctx context.Context, actor identity.User, courseID string, input WorkflowInput) (CourseWorkflowResult, error) {
	current, err := s.repo.GetCourse(ctx, strings.TrimSpace(courseID))
	if err != nil {
		return CourseWorkflowResult{}, err
	}
	if err := validateWorkflowInput(input); err != nil {
		return CourseWorkflowResult{}, err
	}
	if err := s.requireAuthorGrant(ctx, actor, current.PathID, current.SubjectID, coursesGrant); err != nil {
		return CourseWorkflowResult{}, err
	}
	if err := authorizeWorkflow(actor, current.OwnerType, current.OwnerUserID, current.AssignedTeacherID, current.WorkflowStatus, input.Status); err != nil {
		return CourseWorkflowResult{}, err
	}
	notes := strings.TrimSpace(input.ReviewerNotes)
	row, err := s.repo.SetCourseWorkflow(ctx, actor.ID, current.ID, input.ExpectedRevision, input.Status, notes)
	if err != nil {
		return CourseWorkflowResult{}, err
	}
	result := CourseWorkflowResult{Course: row}
	if input.Status != content.WorkflowRejected {
		return result, nil
	}
	result.AuthorNotified, err = s.notifyRejectionAuthor(ctx, "course", "رُفضت دورتك", row.ID, row.Revision, row.Title, notes, row.CreatedBy, row.OwnerUserID, row.AssignedTeacherID)
	return result, err
}

func (s *Service) StaffCourse(ctx context.Context, actor identity.User, courseID string) (content.Course, error) {
	row, err := s.repo.GetCourse(ctx, strings.TrimSpace(courseID))
	if err != nil {
		return content.Course{}, err
	}
	if !canEdit(actor, row.OwnerType, row.OwnerUserID, row.AssignedTeacherID) {
		return content.Course{}, ErrForbidden
	}
	if err := s.requireAuthorGrant(ctx, actor, row.PathID, row.SubjectID, coursesGrant); err != nil {
		return content.Course{}, err
	}
	return row, nil
}

func (s *Service) ListCourses(ctx context.Context, actor identity.User, query content.ListQuery) (content.CoursePage, error) {
	if err := normalizeList(actor, &query); err != nil {
		return content.CoursePage{}, err
	}
	if err := s.prepareTeacherListScope(ctx, actor, &query); err != nil {
		return content.CoursePage{}, err
	}
	return s.repo.ListCourses(ctx, query)
}

func normalizeCourse(actor identity.User, input CourseInput) (content.CourseWrite, error) {
	if len(input.Presentation) > 32<<10 || (len(input.Presentation) > 0 && !json.Valid(input.Presentation)) {
		return content.CourseWrite{}, ErrInvalidInput
	}
	write := content.CourseWrite{
		PathID: strings.TrimSpace(input.PathID), SubjectID: strings.TrimSpace(input.SubjectID),
		Title: strings.TrimSpace(input.Title), Description: strings.TrimSpace(input.Description),
		InstructorName: strings.TrimSpace(input.InstructorName), DurationMinutes: input.DurationMinutes,
		Level: input.Level, OwnerType: input.OwnerType, OwnerUserID: strings.TrimSpace(input.OwnerUserID),
		OwnerSchoolID: strings.TrimSpace(input.OwnerSchoolID), AssignedTeacherID: strings.TrimSpace(input.AssignedTeacherID),
		RevenueSharePercentage: input.RevenueSharePercentage, IsVisible: boolDefault(input.IsVisible, true),
		DripContentEnabled: input.DripContentEnabled, CertificateEnabled: input.CertificateEnabled,
		ThumbnailAssetID: strings.TrimSpace(input.ThumbnailAssetID), Presentation: normalizeJSON(input.Presentation),
		SkillIDs: normalizeIDs(input.SkillIDs),
	}
	if write.Level == "" {
		write.Level = content.CourseBeginner
	}
	if write.PathID == "" || write.SubjectID == "" || write.Title == "" || len(write.Title) > 240 || len(write.Description) > 12000 || len(write.InstructorName) > 160 || write.DurationMinutes < 0 || !content.ValidCourseLevel(write.Level) || len(write.SkillIDs) == 0 || len(write.SkillIDs) > 50 {
		return content.CourseWrite{}, ErrInvalidInput
	}
	if write.RevenueSharePercentage != nil && (*write.RevenueSharePercentage < 0 || *write.RevenueSharePercentage > 100) {
		return content.CourseWrite{}, ErrInvalidInput
	}
	if err := normalizeOwner(actor, &write.OwnerType, &write.OwnerUserID, &write.OwnerSchoolID, &write.AssignedTeacherID); err != nil {
		return content.CourseWrite{}, err
	}
	return write, nil
}

type PublicationInput struct {
	ExpectedRevision int  `json:"expectedRevision"`
	IsPublished      bool `json:"isPublished"`
}

func (s *Service) SetCoursePublication(ctx context.Context, actor identity.User, courseID string, input PublicationInput) (content.Course, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return content.Course{}, ErrForbidden
	}
	courseID = strings.TrimSpace(courseID)
	if courseID == "" || input.ExpectedRevision < 1 {
		return content.Course{}, ErrInvalidInput
	}
	current, err := s.repo.GetCourse(ctx, courseID)
	if err != nil {
		return content.Course{}, err
	}
	if input.IsPublished && current.WorkflowStatus != content.WorkflowApproved {
		return content.Course{}, ErrWorkflow
	}
	return s.repo.SetCoursePublication(ctx, actor.ID, courseID, input.ExpectedRevision, input.IsPublished)
}
