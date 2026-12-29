package application

import (
	"context"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

type SupportScheduleOptions struct {
	Options []org.ScheduleAssignmentOption `json:"options"`
	HasMore bool                           `json:"hasMore"`
}
type supportScheduleOptionReader interface {
	ListSchedulePreviewAssignments(context.Context, string, string, string, string, string, string, int) ([]org.ScheduleAssignmentOption, bool, error)
}

// ScheduleOptions returns just the exact currently eligible staff picker.
// It does not imply teacher availability; POST preview revalidates scope and
// the contract against the requested scheduling horizon.
func (s *InterventionService) ScheduleOptions(ctx context.Context, actor identity.User, schoolID, classID, pathID, subjectID, skillID string) (SupportScheduleOptions, error) {
	if strings.TrimSpace(actor.ID) == "" || (!actor.HasRole(identity.RoleSchoolAdmin) && !actor.HasRole(identity.RoleSupervisor)) {
		return SupportScheduleOptions{}, ErrForbidden
	}
	for _, id := range []*string{&schoolID, &classID, &pathID, &subjectID, &skillID} {
		*id = strings.ToLower(strings.TrimSpace(*id))
		if !coverageUUID.MatchString(*id) {
			return SupportScheduleOptions{}, ErrInvalidInput
		}
	}
	reader, ok := s.org.(supportScheduleOptionReader)
	if !ok {
		return SupportScheduleOptions{}, ErrConflict
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	rows, allowed, err := reader.ListSchedulePreviewAssignments(ctx, actor.ID, schoolID, classID, pathID, subjectID, skillID, 51)
	if err != nil {
		return SupportScheduleOptions{}, err
	}
	if !allowed {
		return SupportScheduleOptions{}, ErrForbidden
	}
	out := SupportScheduleOptions{Options: []org.ScheduleAssignmentOption{}, HasMore: len(rows) > 50}
	out.Options = append(out.Options, rows[:min(len(rows), 50)]...)
	return out, nil
}
