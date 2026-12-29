package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"strings"
)

type IntelligenceGoalsRepository interface {
	IntelligenceGoals(context.Context, reporting.IntelligenceGoalsQuery) (reporting.IntelligenceGoalsPage, error)
}

// WithSyntheticIntelligencePreview is for disposable fixture environments only.
func WithSyntheticIntelligencePreview(enabled bool) func(*Service) {
	return func(s *Service) { s.syntheticIntelligencePreview = enabled }
}

func WithGoalCoverageShadowEnabled(enabled bool) func(*Service) {
	return func(s *Service) { s.goalCoverageShadowEnabled = enabled }
}
func (s *Service) IntelligenceGoals(ctx context.Context, actor identity.User, q reporting.IntelligenceGoalsQuery) (reporting.IntelligenceGoalsPage, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleAdmin) {
		return reporting.IntelligenceGoalsPage{}, ErrForbidden
	}
	q.PathID = strings.TrimSpace(q.PathID)
	q.SubjectID = strings.TrimSpace(q.SubjectID)
	if !uuidPattern.MatchString(q.PathID) || !uuidPattern.MatchString(q.SubjectID) {
		return reporting.IntelligenceGoalsPage{}, ErrInvalidInput
	}
	if q.Page == 0 {
		q.Page = 1
	}
	if q.Limit == 0 {
		q.Limit = 20
	}
	if q.Page < 1 || q.Page > 1000 || q.Limit < 1 || q.Limit > 50 {
		return reporting.IntelligenceGoalsPage{}, ErrInvalidInput
	}
	q.AsOf = s.now().UTC()
	q.SuppressLearnerMetrics = !s.syntheticIntelligencePreview
	reader, ok := s.repo.(IntelligenceGoalsRepository)
	if !ok {
		return reporting.IntelligenceGoalsPage{}, errors.New("intelligence goal reader unavailable")
	}
	out, err := reader.IntelligenceGoals(ctx, q)
	if err != nil {
		return reporting.IntelligenceGoalsPage{}, err
	}
	out.GoalCoverageShadowEnabled = s.goalCoverageShadowEnabled
	out.ReleaseStatus = reporting.IntelligenceSyntheticPreview
	if q.SuppressLearnerMetrics {
		out.ReleaseStatus = reporting.IntelligenceAwaitingPrivacyPolicy
		out.PlansSuppressed = true
		out.ActivePlanStudents = nil
		out.ActivePlans = nil
		out.UpcomingMinutes = nil
	}
	return out, nil
}
