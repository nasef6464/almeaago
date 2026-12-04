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
	return reader.TrainerOverview(ctx, actor)
}
