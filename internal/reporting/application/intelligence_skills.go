package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"strings"
)

type IntelligenceSkillsRepository interface {
	IntelligenceSkills(context.Context, reporting.IntelligenceSkillsQuery) (reporting.IntelligenceSkillsPage, error)
}

func (s *Service) IntelligenceSkills(ctx context.Context, actor identity.User, q reporting.IntelligenceSkillsQuery) (reporting.IntelligenceSkillsPage, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleAdmin) {
		return reporting.IntelligenceSkillsPage{}, ErrForbidden
	}
	q.PathID = strings.TrimSpace(q.PathID)
	q.SubjectID = strings.TrimSpace(q.SubjectID)
	if !uuidPattern.MatchString(q.PathID) || !uuidPattern.MatchString(q.SubjectID) {
		return reporting.IntelligenceSkillsPage{}, ErrInvalidInput
	}
	if q.Days == 0 {
		q.Days = 30
	}
	if q.Days != 30 && q.Days != 60 && q.Days != 90 {
		return reporting.IntelligenceSkillsPage{}, ErrInvalidInput
	}
	if q.Source != "platform_direct_exam" && q.Source != "school_assigned_exam" {
		return reporting.IntelligenceSkillsPage{}, ErrInvalidInput
	}
	if q.Page == 0 {
		q.Page = 1
	}
	if q.Limit == 0 {
		q.Limit = 50
	}
	if q.Page < 1 || q.Page > 1000 || q.Limit < 1 || q.Limit > 50 {
		return reporting.IntelligenceSkillsPage{}, ErrInvalidInput
	}
	q.AsOf = s.now().UTC()
	q.SuppressLearnerMetrics = !s.syntheticIntelligencePreview
	reader, ok := s.repo.(IntelligenceSkillsRepository)
	if !ok {
		return reporting.IntelligenceSkillsPage{}, errors.New("intelligence skill reader unavailable")
	}
	out, err := reader.IntelligenceSkills(ctx, q)
	if err != nil {
		return out, err
	}
	out.ReleaseStatus = reporting.IntelligenceSyntheticPreview
	if q.SuppressLearnerMetrics {
		out.ReleaseStatus = reporting.IntelligenceAwaitingPrivacyPolicy
		for i := range out.Items {
			row := &out.Items[i]
			row.Suppressed = true
			row.QualifiedStudents = nil
			row.UniqueResponses = nil
			row.MeanObservedAccuracy = nil
		}
	}
	return out, nil
}
