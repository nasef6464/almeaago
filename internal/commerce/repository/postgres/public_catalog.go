package postgres

import (
	"context"
	"strings"
	"time"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

func (r *Repository) ListPublicCatalog(ctx context.Context, page, limit int, pathID string) (commerce.PublicCatalogPage, error) {
	return r.listPublicCatalog(ctx, page, limit, pathID, "", "", false)
}

func (r *Repository) ListScopedPublicCatalog(ctx context.Context, page, limit int, pathID, subjectID string, contentType commerce.ContentType) (commerce.PublicCatalogPage, error) {
	return r.listPublicCatalog(ctx, page, limit, pathID, subjectID, contentType, true)
}

func (r *Repository) listPublicCatalog(ctx context.Context, page, limit int, pathID, subjectID string, contentType commerce.ContentType, filtered bool) (commerce.PublicCatalogPage, error) {
	query := `SELECT p.id::text,p.product_type,p.name,p.description,p.price_minor,p.currency,
 COALESCE(pk.package_kind='membership' AND EXISTS(SELECT 1 FROM commerce_package_items i WHERE i.package_id=pk.id) AND NOT EXISTS(SELECT 1 FROM commerce_package_items i WHERE i.package_id=pk.id AND i.scope_type NOT IN ('all','content_type')),false)
 FROM commerce_products p LEFT JOIN commerce_packages pk ON pk.product_id=p.id
 WHERE p.status='active' AND p.is_visible=true AND p.access_mode='paid' AND p.price_minor>0 AND (pk.package_kind IS NULL OR pk.package_kind<>'school')
 AND ($3='' OR EXISTS(SELECT 1 FROM courses c WHERE c.id=p.course_id AND c.path_id=CASE WHEN $3 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $3::uuid END)
  OR EXISTS(SELECT 1 FROM commerce_package_items i
    LEFT JOIN subjects s ON i.scope_type='subject' AND s.id=i.subject_id
    LEFT JOIN courses c ON i.scope_type='course' AND c.id=i.course_id
    WHERE i.package_id=pk.id AND ((i.scope_type='path' AND i.path_id=CASE WHEN $3 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $3::uuid END) OR (i.scope_type='subject' AND s.path_id=CASE WHEN $3 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $3::uuid END) OR (i.scope_type='course' AND c.path_id=CASE WHEN $3 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $3::uuid END))))
 ORDER BY p.price_minor,p.id LIMIT $1 OFFSET $2`
	args := []any{limit + 1, (page - 1) * limit, pathID}
	if filtered {
		query = `SELECT p.id::text,p.product_type,p.name,p.description,p.price_minor,p.currency,
 COALESCE(pk.package_kind='membership' AND EXISTS(SELECT 1 FROM commerce_package_items i WHERE i.package_id=pk.id) AND NOT EXISTS(SELECT 1 FROM commerce_package_items i WHERE i.package_id=pk.id AND i.scope_type NOT IN ('all','content_type')),false)
 FROM commerce_products p JOIN commerce_packages pk ON pk.product_id=p.id
 WHERE p.status='active' AND p.is_visible=true AND p.access_mode='paid' AND p.price_minor>0 AND pk.package_kind<>'school'
 AND EXISTS(SELECT 1 FROM commerce_package_items i
   LEFT JOIN subjects s ON i.scope_type='subject' AND s.id=i.subject_id
   WHERE i.package_id=pk.id AND (
     i.scope_type='all'
     OR (i.scope_type='content_type' AND ($5='' OR i.content_type IN ($5,'all')))
     OR (i.scope_type='path' AND i.path_id=CASE WHEN $3 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $3::uuid END AND ($5='' OR i.content_type IS NULL OR i.content_type IN ($5,'all')))
     OR (i.scope_type='subject' AND s.path_id=CASE WHEN $3 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $3::uuid END AND ($4='' OR i.subject_id=CASE WHEN $4 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $4::uuid END) AND ($5='' OR i.content_type IS NULL OR i.content_type IN ($5,'all')))
   ))
 ORDER BY p.price_minor,p.id LIMIT $1 OFFSET $2`
		args = append(args, subjectID, string(contentType))
	}
	rows, err := r.db.Query(ctx, query, args...)
	if err != nil {
		return commerce.PublicCatalogPage{}, err
	}
	defer rows.Close()
	out := commerce.PublicCatalogPage{Items: []commerce.PublicProduct{}, Page: page, Limit: limit}
	for rows.Next() {
		var p commerce.PublicProduct
		if err = rows.Scan(&p.ID, &p.ProductType, &p.Name, &p.Description, &p.PriceMinor, &p.Currency, &p.PublicMembership); err != nil {
			return out, err
		}
		out.Items = append(out.Items, p)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	return out, nil
}

func (r *Repository) ListPublicMemberships(ctx context.Context) ([]commerce.Product, error) {
	rows, err := r.db.Query(ctx, productSelect+`
WHERE p.status='active'
  AND p.is_visible=true
  AND p.access_mode='paid'
  AND p.price_minor>0
  AND pk.package_kind='membership'
ORDER BY p.price_minor ASC, p.id ASC
LIMIT 100
`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	products := make([]commerce.Product, 0, 12)
	packageIndexes := make(map[string]int)
	packageIDs := make([]string, 0, 12)
	for rows.Next() {
		p, e := scanProduct(rows)
		if e != nil {
			return nil, e
		}
		if p.Package != nil {
			packageIndexes[p.Package.ID] = len(products)
			packageIDs = append(packageIDs, p.Package.ID)
		}
		products = append(products, p)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()
	if len(packageIDs) > 0 {
		items, e := r.db.Query(ctx, packageItemsSelect, packageIDs)
		if e != nil {
			return nil, e
		}
		defer items.Close()
		for items.Next() {
			var packageID string
			var item commerce.PackageItem
			if e = items.Scan(&packageID, &item.ScopeType, &item.CourseID, &item.PathID, &item.SubjectID, &item.ContentType); e != nil {
				return nil, e
			}
			idx := packageIndexes[packageID]
			products[idx].Package.Items = append(products[idx].Package.Items, item)
		}
		if e = items.Err(); e != nil {
			return nil, e
		}
	}
	return products, nil
}

func tierRank(tierID string) int {
	switch tierID {
	case "diamond_vip":
		return 3
	case "golden_excellence":
		return 2
	case "smart_foundation":
		return 1
	default:
		return 0
	}
}

func inferMembershipTierFromCode(code string) string {
	upper := strings.ToUpper(strings.TrimSpace(code))
	switch {
	case strings.Contains(upper, "DIAMOND") || strings.Contains(upper, "VIP"):
		return "diamond_vip"
	case strings.Contains(upper, "EXCELLENCE"):
		return "golden_excellence"
	case strings.Contains(upper, "FOUNDATION"):
		return "smart_foundation"
	default:
		return ""
	}
}

func (r *Repository) ResolveStudentAccessSummary(ctx context.Context, userID string, schoolIDs []string) (commerce.StudentAccessSummary, error) {
	out := commerce.StudentAccessSummary{
		ActiveTierID:       "free_starter",
		AllowedPaths:       []string{},
		SchoolAllowedPaths: []string{},
	}
	rows, err := r.db.Query(ctx, `
SELECT e.subject_type, p.code, COALESCE(pk.package_kind,''), e.expires_at,
       COALESCE(s.name,''), COALESCE(pi.scope_type,''), COALESCE(pi.path_id::text,'')
FROM commerce_entitlements e
JOIN commerce_products p ON p.id=e.product_id
LEFT JOIN commerce_packages pk ON pk.product_id=p.id
LEFT JOIN commerce_package_items pi ON pi.package_id=pk.id
LEFT JOIN schools s ON e.subject_type='school' AND s.id=e.school_id
WHERE e.status='active'
  AND e.starts_at<=now()
  AND (e.expires_at IS NULL OR e.expires_at>now())
  AND p.status='active'
  AND (
    (e.subject_type='user' AND e.user_id=$1::uuid)
    OR
    (e.subject_type='school' AND cardinality($2::uuid[])>0 AND e.school_id=ANY($2::uuid[]))
  )
ORDER BY e.created_at DESC, e.id DESC
`, userID, schoolIDs)
	if err != nil {
		return out, err
	}
	defer rows.Close()

	userPathsSeen := map[string]struct{}{}
	schoolPathsSeen := map[string]struct{}{}
	var bestValidUntil *time.Time

	for rows.Next() {
		var subjectType, code, packageKind, schoolName, scopeType, pathID string
		var expiresAt *time.Time
		if err := rows.Scan(&subjectType, &code, &packageKind, &expiresAt, &schoolName, &scopeType, &pathID); err != nil {
			return out, err
		}
		if subjectType == "school" {
			if out.SchoolName == "" && schoolName != "" {
				out.SchoolName = schoolName
			}
			if scopeType == "all" {
				if _, ok := schoolPathsSeen["*"]; !ok {
					schoolPathsSeen["*"] = struct{}{}
					out.SchoolAllowedPaths = append(out.SchoolAllowedPaths, "*")
				}
			} else if scopeType == "path" && pathID != "" {
				if _, ok := schoolPathsSeen[pathID]; !ok {
					schoolPathsSeen[pathID] = struct{}{}
					out.SchoolAllowedPaths = append(out.SchoolAllowedPaths, pathID)
				}
			}
			continue
		}

		// User entitlement
		tierID := inferMembershipTierFromCode(code)
		if tierID == "" && packageKind == string(commerce.PackageMembership) {
			tierID = "smart_foundation"
		}
		if tierRank(tierID) > tierRank(out.ActiveTierID) {
			out.ActiveTierID = tierID
			bestValidUntil = expiresAt
		} else if tierID != "" && tierID == out.ActiveTierID && expiresAt != nil && (bestValidUntil == nil || expiresAt.After(*bestValidUntil)) {
			bestValidUntil = expiresAt
		}
		if scopeType == "all" {
			if _, ok := userPathsSeen["*"]; !ok {
				userPathsSeen["*"] = struct{}{}
				out.AllowedPaths = append(out.AllowedPaths, "*")
			}
		} else if scopeType == "path" && pathID != "" {
			if _, ok := userPathsSeen[pathID]; !ok {
				userPathsSeen[pathID] = struct{}{}
				out.AllowedPaths = append(out.AllowedPaths, pathID)
			}
		}
	}
	if err := rows.Err(); err != nil {
		return out, err
	}
	if bestValidUntil != nil {
		out.ValidUntil = bestValidUntil.UTC().Format(time.RFC3339)
	}
	return out, nil
}
