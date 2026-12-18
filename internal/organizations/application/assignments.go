package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// assignments.go contains the teaching assignment directory and mutation use cases.

type UpsertAssignmentInput struct {
	TeacherID string
	ClassID   string
	SubjectID string
	Status    org.AssignmentStatus
}

func (s *Service) ListAssignments(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	query org.AssignmentQuery,
) (org.AssignmentPage, error) {
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.AssignmentPage{}, ErrInvalidInput
	}

	switch {
	case actor.HasRole(identity.RoleAdmin):
	case actor.HasRole(identity.RoleTeacher):
		if query.TeacherID != "" && strings.TrimSpace(query.TeacherID) != actor.ID {
			return org.AssignmentPage{}, ErrForbidden
		}
		query.TeacherID = actor.ID
	case actor.HasRole(identity.RoleSchoolAdmin):
		allowed, err := s.repo.HasSchoolPermission(
			ctx,
			actor.ID,
			schoolID,
			org.PermissionSchoolTeachersAssign,
		)
		if err != nil {
			return org.AssignmentPage{}, err
		}
		if !allowed {
			return org.AssignmentPage{}, ErrForbidden
		}
	default:
		return org.AssignmentPage{}, ErrForbidden
	}

	query.Page = clampPage(query.Page)
	query.Limit = clampLimit(query.Limit)
	query.TeacherID = strings.TrimSpace(query.TeacherID)
	query.ClassID = strings.TrimSpace(query.ClassID)
	if query.SubjectID != nil {
		subjectID := strings.TrimSpace(*query.SubjectID)
		query.SubjectID = &subjectID
	}
	if query.Status != nil && !org.ValidAssignmentStatus(*query.Status) {
		return org.AssignmentPage{}, ErrInvalidInput
	}
	return s.repo.ListAssignments(ctx, accessOf(actor), schoolID, query)
}

func (s *Service) UpsertAssignment(
	ctx context.Context,
	actor identity.User,
	schoolID string,
	input UpsertAssignmentInput,
) (org.TeachingAssignment, error) {
	schoolID = strings.TrimSpace(schoolID)
	if schoolID == "" {
		return org.TeachingAssignment{}, ErrInvalidInput
	}

	if !actor.HasRole(identity.RoleAdmin) {
		if !actor.HasRole(identity.RoleSchoolAdmin) {
			return org.TeachingAssignment{}, ErrForbidden
		}
		allowed, err := s.repo.HasSchoolPermission(
			ctx,
			actor.ID,
			schoolID,
			org.PermissionSchoolTeachersAssign,
		)
		if err != nil {
			return org.TeachingAssignment{}, err
		}
		if !allowed {
			return org.TeachingAssignment{}, ErrForbidden
		}
	}

	teacherID := strings.TrimSpace(input.TeacherID)
	classID := strings.TrimSpace(input.ClassID)
	subjectID := strings.TrimSpace(input.SubjectID)
	if teacherID == "" || classID == "" {
		return org.TeachingAssignment{}, ErrInvalidInput
	}
	status := input.Status
	if status == "" {
		status = org.AssignmentStatusActive
	}
	if !org.ValidAssignmentStatus(status) {
		return org.TeachingAssignment{}, ErrInvalidInput
	}
	if status == org.AssignmentStatusActive && subjectID == "" {
		return org.TeachingAssignment{}, ErrInvalidInput
	}

	return s.repo.UpsertAssignment(ctx, actor.ID, schoolID, org.AssignmentWrite{
		TeacherID: teacherID,
		ClassID:   classID,
		SubjectID: subjectID,
		Status:    status,
	})
}
