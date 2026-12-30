package application

import (
	"context"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"strings"
)

type schoolAccessCodeSummaryReader interface {
	SchoolAccessCodesSummary(context.Context, string) (commerce.SchoolAccessCodeSummary, error)
}

func (s *AccessService) SchoolAccessCodesSummary(ctx context.Context, actor identity.User, schoolID string) (commerce.SchoolAccessCodeSummary, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return commerce.SchoolAccessCodeSummary{}, ErrForbidden
	}
	schoolID = strings.TrimSpace(schoolID)
	if !courseIDPattern.MatchString(schoolID) {
		return commerce.SchoolAccessCodeSummary{}, ErrInvalidInput
	}
	reader, ok := s.repo.(schoolAccessCodeSummaryReader)
	if !ok {
		return commerce.SchoolAccessCodeSummary{}, commerce.ErrConflict
	}
	out, err := reader.SchoolAccessCodesSummary(ctx, schoolID)
	if err != nil {
		return commerce.SchoolAccessCodeSummary{}, err
	}
	if out.SchoolID != schoolID || out.TotalCodes < 0 || out.AvailableCodes < 0 || out.AvailableCodes > out.TotalCodes || out.TotalRegisteredUses < 0 || out.AsOf.IsZero() {
		return commerce.SchoolAccessCodeSummary{}, commerce.ErrConflict
	}
	return out, nil
}
