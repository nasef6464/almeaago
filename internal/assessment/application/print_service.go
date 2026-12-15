package application

import (
	"context"
	"strings"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type PrintRepository interface {
	PrintDocument(ctx context.Context, actor string, roles []identity.Role, assessmentID string, variant assessment.PrintVariant, version *int, mode assessment.PrintMode) (assessment.PrintDocument, error)
}

// PrintDocument serves one printable copy. Student, parent and guest never
// reach the repository; scope for staff is decided in the repository query.
// A nil version keeps the published/current behaviour; a non-nil version
// pins that exact assessment version for both the student sheet and the
// answer key, so a key printed after a republish still matches the sheet
// already handed out. Distribution mode (default) serves published
// versions only; preview mode is the separate staff draft preview and
// labels unpublished versions as draft on the sheet.
func (s *Service) PrintDocument(ctx context.Context, actor identity.User, id string, variant assessment.PrintVariant, version *int, mode assessment.PrintMode) (assessment.PrintDocument, error) {
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) &&
		!actor.HasRole(identity.RoleSupervisor) && !actor.HasRole(identity.RoleSchoolAdmin) {
		return assessment.PrintDocument{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	if !validUUID(id) || !assessment.ValidPrintVariant(variant) || !assessment.ValidPrintMode(mode) || (version != nil && *version < 1) {
		return assessment.PrintDocument{}, ErrInvalidInput
	}
	repo, ok := s.repo.(PrintRepository)
	if !ok {
		return assessment.PrintDocument{}, ErrForbidden
	}
	return repo.PrintDocument(ctx, actor.ID, actor.Roles, id, variant, version, mode)
}
