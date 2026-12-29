package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"strings"
)

type IntelligenceOverviewRepository interface {
	IntelligenceOverview(context.Context, reporting.IntelligenceQuery) (reporting.IntelligenceOverview, error)
}

func (s *Service) IntelligenceOverview(ctx context.Context, actor identity.User, q reporting.IntelligenceQuery) (reporting.IntelligenceOverview, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleAdmin) {
		return reporting.IntelligenceOverview{}, ErrForbidden
	}
	q.PathID = strings.TrimSpace(q.PathID)
	q.SubjectID = strings.TrimSpace(q.SubjectID)
	if !uuidPattern.MatchString(q.PathID) || !uuidPattern.MatchString(q.SubjectID) {
		return reporting.IntelligenceOverview{}, ErrInvalidInput
	}
	if q.Days == 0 {
		q.Days = 30
	}
	if q.Days != 30 && q.Days != 60 && q.Days != 90 {
		return reporting.IntelligenceOverview{}, ErrInvalidInput
	}
	q.AsOf = s.now().UTC()
	q.SuppressLearnerMetrics = !s.syntheticIntelligencePreview
	reader, ok := s.repo.(IntelligenceOverviewRepository)
	if !ok {
		return reporting.IntelligenceOverview{}, errors.New("intelligence reader unavailable")
	}
	out, err := reader.IntelligenceOverview(ctx, q)
	if err != nil {
		return out, err
	}
	out.ReleaseStatus = reporting.IntelligenceSyntheticPreview
	if q.SuppressLearnerMetrics {
		out.ReleaseStatus = reporting.IntelligenceAwaitingPrivacyPolicy
		for i := range out.Sources {
			row := &out.Sources[i]
			row.Suppressed = true
			row.MeasuredStudents = nil
			row.DistinctResponses = nil
			row.CorrectResponses = nil
			row.RawAccuracy = nil
		}
	}
	return out, nil
}
