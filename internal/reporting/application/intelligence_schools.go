package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"strings"
)

type IntelligenceSchoolsRepository interface {
	IntelligenceSchools(context.Context, reporting.IntelligenceSchoolsQuery) (reporting.IntelligenceSchoolsPage, error)
}

func (s *Service) IntelligenceSchools(ctx context.Context, actor identity.User, q reporting.IntelligenceSchoolsQuery) (reporting.IntelligenceSchoolsPage, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleAdmin) {
		return reporting.IntelligenceSchoolsPage{}, ErrForbidden
	}
	q.PathID = strings.TrimSpace(q.PathID)
	q.SubjectID = strings.TrimSpace(q.SubjectID)
	if !uuidPattern.MatchString(q.PathID) || !uuidPattern.MatchString(q.SubjectID) {
		return reporting.IntelligenceSchoolsPage{}, ErrInvalidInput
	}
	if q.Days == 0 {
		q.Days = 30
	}
	if q.Days != 30 && q.Days != 60 && q.Days != 90 {
		return reporting.IntelligenceSchoolsPage{}, ErrInvalidInput
	}
	if q.Page == 0 {
		q.Page = 1
	}
	if q.Limit == 0 {
		q.Limit = 20
	}
	if q.Page < 1 || q.Page > 1000 || q.Limit < 1 || q.Limit > 50 {
		return reporting.IntelligenceSchoolsPage{}, ErrInvalidInput
	}
	q.AsOf = s.now().UTC()
	q.SuppressLearnerMetrics = !s.syntheticIntelligencePreview
	reader, ok := s.repo.(IntelligenceSchoolsRepository)
	if !ok {
		return reporting.IntelligenceSchoolsPage{}, errors.New("intelligence school reader unavailable")
	}
	out, err := reader.IntelligenceSchools(ctx, q)
	if err != nil {
		return out, err
	}
	out.ReleaseStatus = reporting.IntelligenceSyntheticPreview
	if q.SuppressLearnerMetrics {
		out.ReleaseStatus = reporting.IntelligenceAwaitingPrivacyPolicy
		for i := range out.Items {
			row := &out.Items[i]
			row.Suppressed = true
			row.InterventionStudents = nil
			row.Interventions = nil
			row.StudentsWithRecordedOutcome = nil
			row.StudentsWithoutRecordedOutcome = nil
		}
	}
	return out, nil
}
