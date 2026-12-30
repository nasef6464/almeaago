package application

import (
	"context"
	"errors"
	"strings"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// WorksheetReader owns the complete current-scope and pinned-version check.
// A generic assessment or question read cannot substitute for this operation.
type WorksheetReader interface {
	ReadTeacherWorksheet(context.Context, string, string, int, bool) (assessment.Worksheet, error)
}

func (s *Service) TeacherWorksheet(ctx context.Context, actor identity.User, id string, revision int, includeKey bool) (assessment.Worksheet, error) {
	if !actor.HasRole(identity.RoleTeacher) {
		return assessment.Worksheet{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	if !validUUID(actor.ID) || !validUUID(id) || revision < 1 {
		return assessment.Worksheet{}, ErrInvalidInput
	}
	reader, ok := s.repo.(WorksheetReader)
	if !ok {
		return assessment.Worksheet{}, errors.New("worksheet reader unavailable")
	}
	return reader.ReadTeacherWorksheet(ctx, actor.ID, id, revision, includeKey)
}
