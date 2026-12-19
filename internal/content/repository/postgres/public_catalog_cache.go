package postgres

import (
	"context"

	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
)

// invalidatePublicCatalogCache bumps the commerce public catalog cache generation
// after a course mutation that can change CourseCommerceScope: path/subject,
// workflow approval, publication or visibility. The content repository reuses the
// same shared Redis store as taxonomy caching; a nil cache is a no-op.
func (r *Repository) invalidatePublicCatalogCache(ctx context.Context) {
	if r == nil || r.cache == nil {
		return
	}
	commerceapp.InvalidatePublicCatalogCache(ctx, r.cache)
}
