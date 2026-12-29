package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"strings"
)

type ContentQualityRepository interface {
	ContentQuality(context.Context, reporting.ContentQualityQuery) (reporting.ContentQualityPage, error)
}

func (s *Service) ContentQuality(ctx context.Context, actor identity.User, q reporting.ContentQualityQuery) (reporting.ContentQualityPage, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleAdmin) {
		return reporting.ContentQualityPage{}, ErrForbidden
	}
	q.PathID = strings.TrimSpace(q.PathID)
	q.SubjectID = strings.TrimSpace(q.SubjectID)
	if !uuidPattern.MatchString(q.PathID) || !uuidPattern.MatchString(q.SubjectID) {
		return reporting.ContentQualityPage{}, ErrInvalidInput
	}
	if q.Page == 0 {
		q.Page = 1
	}
	if q.Limit == 0 {
		q.Limit = 50
	}
	if q.Page < 1 || q.Page > 1000 || q.Limit < 1 || q.Limit > 100 {
		return reporting.ContentQualityPage{}, ErrInvalidInput
	}
	reader, ok := s.repo.(ContentQualityRepository)
	if !ok {
		return reporting.ContentQualityPage{}, errors.New("content quality reader unavailable")
	}
	return reader.ContentQuality(ctx, q)
}
