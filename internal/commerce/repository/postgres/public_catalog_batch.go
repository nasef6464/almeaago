package postgres

import (
	"context"

	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

var _ commerceapp.PublicCatalogBatchRepository = (*Repository)(nil)

// This file implements application.PublicCatalogBatchRepository so one storefront
// page is read in a fixed number of statements. The scope queries mirror the
// owning modules' reference rules; public_catalog_batch_integration_test.go
// compares them with the content/taxonomy resolvers on the same database:
//   - content.CourseCommerceScope: workflow_status=approved AND is_published AND is_visible
//   - taxonomy.ValidCommerceScope: active paths/subjects with an active parent path
//   - taxonomy.PublicCommerceScopeVisible: recursive active/visible path ancestry,
//     visible subject, and active/visible level when the subject has one.

// GetProductsByIDs loads full products, including package items in the same order
// as GetProduct, in two statements (products/packages, then package items).
func (r *Repository) GetProductsByIDs(ctx context.Context, ids []string) (map[string]commerce.Product, error) {
	out := make(map[string]commerce.Product, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := r.db.Query(ctx, productSelect+` WHERE p.id = ANY($1::uuid[]) ORDER BY p.id`, ids)
	if err != nil {
		return nil, err
	}
	packageIDs := make([]string, 0, len(ids))
	packageProduct := make(map[string]string, len(ids))
	for rows.Next() {
		p, e := scanProduct(rows)
		if e != nil {
			rows.Close()
			return nil, e
		}
		out[p.ID] = p
		if p.Package != nil {
			packageIDs = append(packageIDs, p.Package.ID)
			packageProduct[p.Package.ID] = p.ID
		}
	}
	if err = rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	if len(packageIDs) == 0 {
		return out, nil
	}
	items, err := r.db.Query(ctx, `
SELECT package_id::text,scope_type,COALESCE(course_id::text,''),COALESCE(path_id::text,''),COALESCE(subject_id::text,''),COALESCE(content_type,'')
FROM commerce_package_items WHERE package_id = ANY($1::uuid[])
ORDER BY package_id,scope_type,course_id,path_id,subject_id,content_type`, packageIDs)
	if err != nil {
		return nil, err
	}
	for items.Next() {
		var packageID string
		var item commerce.PackageItem
		if err = items.Scan(&packageID, &item.ScopeType, &item.CourseID, &item.PathID, &item.SubjectID, &item.ContentType); err != nil {
			items.Close()
			return nil, err
		}
		productID := packageProduct[packageID]
		p := out[productID]
		p.Package.Items = append(p.Package.Items, item)
		out[productID] = p
	}
	if err = items.Err(); err != nil {
		items.Close()
		return nil, err
	}
	items.Close()
	return out, nil
}

// ResolvePublicCatalogCourseScopes mirrors content.CourseCommerceScope for a batch
// of course IDs in one statement. Courses that do not exist are absent from the map.
func (r *Repository) ResolvePublicCatalogCourseScopes(ctx context.Context, courseIDs []string) (map[string]commerceapp.PublicCatalogCourseScope, error) {
	out := make(map[string]commerceapp.PublicCatalogCourseScope, len(courseIDs))
	if len(courseIDs) == 0 {
		return out, nil
	}
	rows, err := r.db.Query(ctx, `
SELECT id::text,path_id::text,subject_id::text,
       workflow_status='approved' AND is_published=true AND is_visible=true
FROM courses WHERE id = ANY($1::uuid[])`, courseIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var scope commerceapp.PublicCatalogCourseScope
		if err = rows.Scan(&id, &scope.PathID, &scope.SubjectID, &scope.Eligible); err != nil {
			return nil, err
		}
		out[id] = scope
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

// ResolvePublicCatalogScopeChecks returns the batched validation and public
// visibility answers for the unique taxonomy targets of one catalog page.
func (r *Repository) ResolvePublicCatalogScopeChecks(ctx context.Context, pathIDs, subjectIDs []string) (commerceapp.PublicCatalogScopeChecks, error) {
	out := commerceapp.PublicCatalogScopeChecks{
		ValidPaths:      map[string]bool{},
		ValidSubjects:   map[string]bool{},
		VisiblePaths:    map[string]bool{},
		VisibleSubjects: map[string]string{},
	}
	if len(pathIDs) == 0 && len(subjectIDs) == 0 {
		return out, nil
	}
	if pathIDs == nil {
		pathIDs = []string{}
	}
	if subjectIDs == nil {
		subjectIDs = []string{}
	}
	rows, err := r.db.Query(ctx, `
WITH RECURSIVE public_paths AS (
  SELECT id FROM paths WHERE parent_path_id IS NULL AND status='active' AND COALESCE(presentation->>'isVisible','true') <> 'false'
  UNION ALL
  SELECT p.id FROM paths p JOIN public_paths parent ON parent.id=p.parent_path_id
  WHERE p.status='active' AND COALESCE(p.presentation->>'isVisible','true') <> 'false'
)
SELECT 'valid_path' AS kind, p.id::text AS id, '' AS path_id
FROM paths p WHERE p.id = ANY($1::uuid[]) AND p.status='active'
UNION ALL
SELECT 'valid_subject', s.id::text, ''
FROM subjects s JOIN paths p ON p.id=s.path_id
WHERE s.id = ANY($2::uuid[]) AND s.status='active' AND p.status='active'
UNION ALL
SELECT 'visible_path', p.id::text, ''
FROM public_paths p WHERE p.id = ANY($1::uuid[])
UNION ALL
SELECT 'visible_subject', s.id::text, s.path_id::text
FROM subjects s
JOIN public_paths p ON p.id=s.path_id
LEFT JOIN levels level ON level.id=s.level_id AND level.path_id=p.id
WHERE s.id = ANY($2::uuid[])
  AND s.status='active'
  AND COALESCE(s.presentation->>'isVisible','true') <> 'false'
  AND (s.level_id IS NULL OR (level.status='active' AND COALESCE(level.presentation->>'isVisible','true') <> 'false'))`, pathIDs, subjectIDs)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var kind, id, pathID string
		if err = rows.Scan(&kind, &id, &pathID); err != nil {
			return out, err
		}
		switch kind {
		case "valid_path":
			out.ValidPaths[id] = true
		case "valid_subject":
			out.ValidSubjects[id] = true
		case "visible_path":
			out.VisiblePaths[id] = true
		case "visible_subject":
			out.VisibleSubjects[id] = pathID
		}
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	return out, nil
}
