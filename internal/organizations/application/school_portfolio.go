package application

import (
	"context"
	"strings"
	"unicode/utf8"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

func (s *Service) SchoolPortfolio(ctx context.Context, actor identity.User, query org.SchoolPortfolioQuery) (org.SchoolPortfolioPage, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return org.SchoolPortfolioPage{}, ErrForbidden
	}
	query.Search = strings.TrimSpace(query.Search)
	if query.Readiness == "" {
		query.Readiness = "all"
	}
	switch query.Readiness {
	case "all", "ready", "near_ready", "needs_setup":
	default:
		return org.SchoolPortfolioPage{}, ErrInvalidInput
	}
	if query.Page < 1 || query.Page > 1000000 || query.Limit < 1 || query.Limit > 25 || len(query.Search) > 120 || !utf8.ValidString(query.Search) || strings.ContainsRune(query.Search, 0) {
		return org.SchoolPortfolioPage{}, ErrInvalidInput
	}
	return s.repo.SchoolPortfolio(ctx, query)
}
func (s *Service) SchoolPortfolioSummary(ctx context.Context, actor identity.User) (org.SchoolPortfolioSummary, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return org.SchoolPortfolioSummary{}, ErrForbidden
	}
	return s.repo.SchoolPortfolioSummary(ctx)
}
