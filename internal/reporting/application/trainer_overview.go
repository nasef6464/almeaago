package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

type TrainerOverviewRepository interface {
	TrainerOverview(ctx context.Context, actor identity.User) (reporting.TrainerOverview, error)
}

func (s *Service) TrainerOverview(
	ctx context.Context,
	actor identity.User,
) (reporting.TrainerOverview, error) {
	if strings.TrimSpace(actor.ID) == "" {
		return reporting.TrainerOverview{}, ErrForbidden
	}
	if !actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		return reporting.TrainerOverview{}, ErrForbidden
	}
	reader, ok := s.repo.(TrainerOverviewRepository)
	if !ok {
		return reporting.TrainerOverview{
			Skills: []reporting.TrainerSkillMastery{},
			Revenue: reporting.TrainerRevenueSummary{
				Available: false,
				Reason:    "خدمة تقارير المدرب غير مهيأة.",
			},
		}, nil
	}
	var out reporting.TrainerOverview
	var err error
	if previewReader, ok := s.repo.(interface {
		TrainerOverviewWithSkillPreview(context.Context, identity.User, bool) (reporting.TrainerOverview, error)
	}); ok {
		out, err = previewReader.TrainerOverviewWithSkillPreview(ctx, actor, s.syntheticIntelligencePreview)
	} else {
		out, err = reader.TrainerOverview(ctx, actor)
	}
	if err != nil {
		return out, err
	}
	out.SkillReleaseStatus = reporting.IntelligenceSyntheticPreview
	if !s.syntheticIntelligencePreview {
		out.Skills = []reporting.TrainerSkillMastery{}
		out.SkillReleaseStatus = reporting.IntelligenceAwaitingPrivacyPolicy
	}
	return out, nil
}
