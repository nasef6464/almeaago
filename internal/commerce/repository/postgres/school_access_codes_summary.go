package postgres

import (
	"context"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

// Keep the availability predicate aligned with the Organizations school
// portfolio projection. One statement gives a coherent timestamp and totals.
func (r *Repository) SchoolAccessCodesSummary(ctx context.Context, schoolID string) (commerce.SchoolAccessCodeSummary, error) {
	out := commerce.SchoolAccessCodeSummary{SchoolID: schoolID}
	err := r.db.QueryRow(ctx, `
SELECT count(*),
       count(*) FILTER (WHERE status='active' AND starts_at<=now() AND expires_at>now() AND current_uses<max_uses),
       COALESCE(sum(current_uses),0)::bigint, now()
FROM commerce_access_codes
WHERE school_id=$1::uuid
`, schoolID).Scan(&out.TotalCodes, &out.AvailableCodes, &out.TotalRegisteredUses, &out.AsOf)
	if err != nil {
		return commerce.SchoolAccessCodeSummary{}, mapError(err)
	}
	out.AsOf = out.AsOf.UTC()
	return out, nil
}
