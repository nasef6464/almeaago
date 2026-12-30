package postgres

import "context"

// Preserve the existing school-admin product exclusion predicate: an active
// stored grant that has not expired, including a future scheduled start.
// This does not change the authoritative grant or seat-access policy.
func (r *Repository) HasCurrentStoredSchoolGrant(ctx context.Context, schoolID, productID string) (bool, error) {
	var found bool
	err := r.db.QueryRow(ctx, `
SELECT EXISTS (
 SELECT 1 FROM commerce_entitlements
 WHERE subject_type='school' AND school_id=$1::uuid AND product_id=$2::uuid
   AND status='active' AND (expires_at IS NULL OR expires_at>now())
)`, schoolID, productID).Scan(&found)
	return found, err
}
