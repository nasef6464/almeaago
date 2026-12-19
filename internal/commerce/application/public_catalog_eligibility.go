package application

import (
	"context"
	"errors"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

// publicCatalogEligiblePerItem is the original storefront eligibility projection:
// one GetProduct and one resolver round trip per row/scope. It remains the
// fallback for repositories that do not implement PublicCatalogBatchRepository.
func (s *Service) publicCatalogEligiblePerItem(ctx context.Context, rows []commerce.PublicProduct, pathID, subjectID string, contentType commerce.ContentType, filtered bool) ([]commerce.PublicProduct, error) {
	eligible := make([]commerce.PublicProduct, 0, len(rows))
	for _, row := range rows {
		p, e := s.repo.GetProduct(ctx, row.ID)
		if errors.Is(e, commerce.ErrNotFound) {
			continue
		}
		if e != nil {
			return nil, e
		}
		if p.Status != commerce.ProductActive || !p.IsVisible || p.AccessMode != commerce.AccessPaid || p.PriceMinor < 1 {
			continue
		}
		w := commerce.ProductWrite{ProductType: p.ProductType, CourseID: p.CourseID}
		if p.ProductType != commerce.ProductCourse {
			if p.Package == nil || p.Package.PackageKind == commerce.PackageSchool {
				continue
			}
			w.Package = &commerce.PackageWrite{Items: p.Package.Items}
		}
		if e = s.validateProductTargets(ctx, &w); e != nil {
			if errors.Is(e, commerce.ErrConflict) || errors.Is(e, commerce.ErrNotFound) {
				continue
			}
			return nil, e
		}
		publicVisible, e := s.publicTargetsVisible(ctx, p)
		if e != nil {
			return nil, e
		}
		if !publicVisible {
			continue
		}
		if filtered {
			matches, e := s.publicPackageMatchesScope(ctx, p, pathID, subjectID, contentType)
			if e != nil {
				return nil, e
			}
			if !matches {
				continue
			}
		} else if pathID != "" {
			matches, e := s.publicProductMatchesPath(ctx, p, pathID)
			if e != nil {
				return nil, e
			}
			if !matches {
				continue
			}
		}
		eligible = append(eligible, publicCatalogProduct(p))
	}
	return eligible, nil
}
