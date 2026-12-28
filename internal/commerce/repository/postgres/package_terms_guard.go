package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

// A package is a live access policy, not just an offer. The product row lock
// serializes edits with checkout and grant creation. Existing scope rules may
// be retained or extended; a change that removes access needs a separate product.
func protectPackageTermsTx(ctx context.Context, tx pgx.Tx, id string, expected int, w commerce.ProductWrite) error {
	if w.ProductType != commerce.ProductPackage && w.ProductType != commerce.ProductMembership {
		return nil
	}
	if w.Package == nil {
		return commerce.ErrConflict
	}
	var currentStatus commerce.ProductStatus
	var currentMode commerce.AccessMode
	var revision int
	err := tx.QueryRow(ctx, `SELECT status,access_mode,revision FROM commerce_products WHERE id=$1::uuid AND product_type=$2 FOR UPDATE`, id, string(w.ProductType)).Scan(&currentStatus, &currentMode, &revision)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && revision != expected {
		return commerce.ErrVersionConflict
	}
	if err != nil {
		return mapError(err)
	}
	var packageID string
	var kind commerce.PackageKind
	var seats, days *int
	if err = tx.QueryRow(ctx, `SELECT id::text,package_kind,seat_capacity,validity_days FROM commerce_packages WHERE product_id=$1::uuid`, id).Scan(&packageID, &kind, &seats, &days); err != nil {
		return mapError(err)
	}
	// Compare policy as a set; reordering an identical scope does not affect rights.
	next := make(map[commerce.PackageItem]struct{}, len(w.Package.Items))
	for _, item := range w.Package.Items {
		next[item] = struct{}{}
	}
	removesScope := false
	rows, err := tx.Query(ctx, `SELECT scope_type,COALESCE(course_id::text,''),COALESCE(path_id::text,''),COALESCE(subject_id::text,''),COALESCE(content_type,'') FROM commerce_package_items WHERE package_id=$1::uuid`, packageID)
	if err != nil {
		return mapError(err)
	}
	for rows.Next() {
		var item commerce.PackageItem
		if err = rows.Scan(&item.ScopeType, &item.CourseID, &item.PathID, &item.SubjectID, &item.ContentType); err != nil {
			rows.Close()
			return mapError(err)
		}
		if !retainsPackageScope(next, item) {
			removesScope = true
		}
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return mapError(err)
	}
	changesTerms := removesScope || kind != w.Package.PackageKind || !sameOptionalInt(seats, w.Package.SeatCapacity) || !sameOptionalInt(days, w.Package.ValidityDays) || (currentStatus != w.Status && w.Status != commerce.ProductActive)
	changesMode := currentMode != w.AccessMode
	if !changesTerms && !changesMode {
		return nil
	}
	// Archived/paused codes may be reactivated, so their unused promise is
	// protected until expiry too.
	var grants, pending, codes bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM commerce_entitlements WHERE product_id=$1::uuid AND status='active' AND (expires_at IS NULL OR expires_at>now())),
 EXISTS(SELECT 1 FROM commerce_payment_requests WHERE product_id=$1::uuid AND status='pending'),
 EXISTS(SELECT 1 FROM commerce_access_codes WHERE product_id=$1::uuid AND expires_at>now() AND current_uses<max_uses)`, id).Scan(&grants, &pending, &codes)
	if err != nil {
		return mapError(err)
	}
	if (changesTerms && (grants || pending || codes)) || (changesMode && codes) {
		return commerce.ErrPackageTermsProtected
	}
	return nil
}

func sameOptionalInt(a, b *int) bool { return a == nil && b == nil || a != nil && b != nil && *a == *b }

// Whole-material/path replaces any partial rule for that exact same target.
// Do not collapse a specific subject rule into a path rule: later taxonomy
// moves could otherwise silently remove that subject from an old subscriber.
func retainsPackageScope(next map[commerce.PackageItem]struct{}, old commerce.PackageItem) bool {
	if _, ok := next[old]; ok {
		return true
	}
	if old.ScopeType == commerce.ScopePath || old.ScopeType == commerce.ScopeSubject || old.ScopeType == commerce.ScopeContentType {
		whole := old
		whole.ContentType = commerce.ContentAll
		if _, ok := next[whole]; ok {
			return true
		}
		if old.ScopeType != commerce.ScopeContentType {
			whole.ContentType = ""
			if _, ok := next[whole]; ok {
				return true
			}
		}
	}
	return false
}

// Store policy snapshots alongside the normal audit revision to reconstruct
// which terms were offered without altering existing entitlement rows.
func packageProductAuditMetadata(w commerce.ProductWrite, revision int) map[string]any {
	metadata := map[string]any{"type": w.ProductType, "courseId": w.CourseID, "revision": revision, "status": w.Status, "accessMode": w.AccessMode, "priceMinor": w.PriceMinor, "currency": w.Currency, "isVisible": w.IsVisible}
	if w.Package != nil {
		metadata["packageKind"] = w.Package.PackageKind
		metadata["scopeItems"] = w.Package.Items
		metadata["seatCapacity"] = w.Package.SeatCapacity
		metadata["validityDays"] = w.Package.ValidityDays
	}
	if w.CopiedFromProductID != "" {
		metadata["copiedFromProductId"] = w.CopiedFromProductID
		metadata["copiedFromProductRevision"] = w.CopiedFromProductRevision
	}
	return metadata
}
