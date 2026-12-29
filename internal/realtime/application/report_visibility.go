package application

import (
	"context"
	"encoding/json"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) directorIndividualPermission(ctx context.Context, actorID, schoolID string) (bool, error) {
	if s.org == nil {
		return false, ErrForbidden
	}
	return s.org.HasSchoolPermission(ctx, actorID, schoolID, org.PermissionSchoolReportsDetailedView)
}

// Call only after canView: teacher ownership and supervisor delegation have
// already been checked. A director's live monitoring permission is not a
// permission to inspect individual selected answers, scores and event logs.
func (s *Service) canViewIndividualReport(ctx context.Context, actor identity.User, session realtime.Session) (bool, error) {
	if actor.HasRole(identity.RoleAdmin) || actor.HasRole(identity.RoleTeacher) ||
		!actor.HasRole(identity.RoleSchoolAdmin) {
		return true, nil
	}
	return s.directorIndividualPermission(ctx, actor.ID, session.SchoolID)
}

func (s *Service) scopedReport(ctx context.Context, actor identity.User, session realtime.Session) (realtime.ReportSnapshot, error) {
	allowed, err := s.canViewIndividualReport(ctx, actor, session)
	if err != nil {
		return realtime.ReportSnapshot{}, err
	}
	report, err := s.repo.GetReport(ctx, session.ID)
	if err != nil || allowed {
		return report, err
	}
	// Redact the read projection, never change the immutable snapshot.
	fields := map[string]json.RawMessage{}
	if err = json.Unmarshal(report.Snapshot, &fields); err != nil {
		return realtime.ReportSnapshot{}, err
	}
	delete(fields, "studentResponses")
	fields["individualEvidenceRestricted"] = json.RawMessage("true")
	report.Snapshot, err = json.Marshal(fields)
	return report, err
}
