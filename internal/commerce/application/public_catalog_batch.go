package application

import (
	"context"
	"errors"
	"sort"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

// PublicCatalogBatchRepository is the optional batched read contract PublicCatalog
// uses instead of one product/scope lookup per row. The Postgres repository
// implements it; any other repository keeps the original per-item path.
type PublicCatalogBatchRepository interface {
	// GetProductsByIDs loads the full Product records (including ordered package
	// items) for the given IDs in a fixed number of statements.
	GetProductsByIDs(ctx context.Context, ids []string) (map[string]commerce.Product, error)
	// ResolvePublicCatalogCourseScopes returns the canonical scope and publication
	// eligibility for each existing course ID, mirroring CourseCommerceScope.
	ResolvePublicCatalogCourseScopes(ctx context.Context, courseIDs []string) (map[string]PublicCatalogCourseScope, error)
	// ResolvePublicCatalogScopeChecks validates active path/subject targets and
	// resolves the public visibility of paths and subjects.
	ResolvePublicCatalogScopeChecks(ctx context.Context, pathIDs, subjectIDs []string) (PublicCatalogScopeChecks, error)
}

// PublicCatalogCourseScope mirrors content.CourseCommerceScope for one course.
type PublicCatalogCourseScope struct {
	PathID    string
	SubjectID string
	Eligible  bool
}

// PublicCatalogScopeChecks is the batched validation and public visibility result
// for the unique taxonomy targets of one catalog page.
type PublicCatalogScopeChecks struct {
	ValidPaths      map[string]bool
	ValidSubjects   map[string]bool
	VisiblePaths    map[string]bool
	VisibleSubjects map[string]string // visible subject ID -> canonical path ID
}

// publicCatalogScopeIndex holds the batched scope reads for one catalog request.
// It lets the eligibility rules run per product without issuing per-item queries.
type publicCatalogScopeIndex struct {
	courses         map[string]PublicCatalogCourseScope
	validPaths      map[string]bool
	validSubjects   map[string]bool
	visiblePaths    map[string]bool
	visibleSubjects map[string]string

	catalogAvailable          bool
	taxonomyAvailable         bool
	publicVisibilitySupported bool
}

func (s *Service) publicCatalogEligible(ctx context.Context, rows []commerce.PublicProduct, pathID, subjectID string, contentType commerce.ContentType, filtered bool) ([]commerce.PublicProduct, error) {
	if batch, ok := s.repo.(PublicCatalogBatchRepository); ok {
		return s.publicCatalogEligibleBatched(ctx, batch, rows, pathID, subjectID, contentType, filtered)
	}
	return s.publicCatalogEligiblePerItem(ctx, rows, pathID, subjectID, contentType, filtered)
}

// publicCatalogEligibleBatched reproduces the storefront eligibility projection
// from one product batch and one scope batch instead of GetProduct/scope calls
// per row. Row order, filtering and projections stay identical to the per-item loop.
func (s *Service) publicCatalogEligibleBatched(ctx context.Context, repo PublicCatalogBatchRepository, rows []commerce.PublicProduct, pathID, subjectID string, contentType commerce.ContentType, filtered bool) ([]commerce.PublicProduct, error) {
	ids := make([]string, 0, len(rows))
	for _, row := range rows {
		ids = append(ids, row.ID)
	}
	products, err := repo.GetProductsByIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	candidates := make([]commerce.Product, 0, len(rows))
	for _, row := range rows {
		p, ok := products[row.ID]
		if !ok {
			continue // GetProduct would report ErrNotFound and the row is skipped.
		}
		if p.Status != commerce.ProductActive || !p.IsVisible || p.AccessMode != commerce.AccessPaid || p.PriceMinor < 1 {
			continue
		}
		if p.ProductType != commerce.ProductCourse && (p.Package == nil || p.Package.PackageKind == commerce.PackageSchool) {
			continue
		}
		candidates = append(candidates, p)
	}
	if len(candidates) == 0 {
		return []commerce.PublicProduct{}, nil
	}
	idx, err := s.publicCatalogScopeIndex(ctx, repo, candidates, pathID, subjectID)
	if err != nil {
		return nil, err
	}
	eligible := make([]commerce.PublicProduct, 0, len(candidates))
	for _, p := range candidates {
		if e := s.validatePublicCatalogTargets(p, idx); e != nil {
			if errors.Is(e, commerce.ErrConflict) || errors.Is(e, commerce.ErrNotFound) {
				continue
			}
			return nil, e
		}
		if !s.publicCatalogTargetsVisible(p, idx) {
			continue
		}
		if filtered {
			if !s.publicCatalogPackageMatchesScope(p, pathID, subjectID, contentType, idx) {
				continue
			}
		} else if pathID != "" && !s.publicCatalogProductMatchesPath(p, pathID, idx) {
			continue
		}
		eligible = append(eligible, publicCatalogProduct(p))
	}
	return eligible, nil
}

type publicCatalogScopeTargets struct {
	courseIDs  map[string]struct{}
	pathIDs    map[string]struct{}
	subjectIDs map[string]struct{}
}

func newPublicCatalogScopeTargets() *publicCatalogScopeTargets {
	return &publicCatalogScopeTargets{
		courseIDs:  map[string]struct{}{},
		pathIDs:    map[string]struct{}{},
		subjectIDs: map[string]struct{}{},
	}
}

func (t *publicCatalogScopeTargets) addCourse(id string) {
	if id != "" {
		t.courseIDs[id] = struct{}{}
	}
}

func (t *publicCatalogScopeTargets) addPath(id string) {
	if id != "" {
		t.pathIDs[id] = struct{}{}
	}
}

func (t *publicCatalogScopeTargets) addSubject(id string) {
	if id != "" {
		t.subjectIDs[id] = struct{}{}
	}
}

func sortedStringSet(set map[string]struct{}) []string {
	out := make([]string, 0, len(set))
	for value := range set {
		out = append(out, value)
	}
	sort.Strings(out)
	return out
}

// publicCatalogScopeIndex resolves the unique scope targets of the candidate
// products in two batched reads (course scopes, then taxonomy checks).
func (s *Service) publicCatalogScopeIndex(ctx context.Context, repo PublicCatalogBatchRepository, products []commerce.Product, pathID, subjectID string) (*publicCatalogScopeIndex, error) {
	targets := newPublicCatalogScopeTargets()
	targets.addPath(pathID)
	targets.addSubject(subjectID)
	for _, p := range products {
		if p.ProductType == commerce.ProductCourse {
			targets.addCourse(p.CourseID)
			continue
		}
		if p.Package == nil {
			continue
		}
		for _, item := range p.Package.Items {
			switch item.ScopeType {
			case commerce.ScopeCourse:
				targets.addCourse(item.CourseID)
			case commerce.ScopePath:
				targets.addPath(item.PathID)
			case commerce.ScopeSubject:
				targets.addSubject(item.SubjectID)
			}
		}
	}
	idx := &publicCatalogScopeIndex{
		courses:           map[string]PublicCatalogCourseScope{},
		validPaths:        map[string]bool{},
		validSubjects:     map[string]bool{},
		visiblePaths:      map[string]bool{},
		visibleSubjects:   map[string]string{},
		catalogAvailable:  s.catalog != nil,
		taxonomyAvailable: s.taxonomy != nil,
	}
	if s.taxonomy != nil {
		_, idx.publicVisibilitySupported = s.taxonomy.(PublicCatalogScopeResolver)
	}
	if idx.catalogAvailable && len(targets.courseIDs) > 0 {
		courses, err := repo.ResolvePublicCatalogCourseScopes(ctx, sortedStringSet(targets.courseIDs))
		if err != nil {
			return nil, err
		}
		for id, scope := range courses {
			idx.courses[id] = scope
			// Course visibility is public scope visibility for the course's own
			// canonical path and subject; include both in the taxonomy batch.
			targets.addPath(scope.PathID)
			targets.addSubject(scope.SubjectID)
		}
	}
	if idx.taxonomyAvailable && (len(targets.pathIDs) > 0 || len(targets.subjectIDs) > 0) {
		checks, err := repo.ResolvePublicCatalogScopeChecks(ctx, sortedStringSet(targets.pathIDs), sortedStringSet(targets.subjectIDs))
		if err != nil {
			return nil, err
		}
		if checks.ValidPaths != nil {
			idx.validPaths = checks.ValidPaths
		}
		if checks.ValidSubjects != nil {
			idx.validSubjects = checks.ValidSubjects
		}
		if checks.VisiblePaths != nil {
			idx.visiblePaths = checks.VisiblePaths
		}
		if checks.VisibleSubjects != nil {
			idx.visibleSubjects = checks.VisibleSubjects
		}
	}
	return idx, nil
}

// visible mirrors taxonomy.PublicCommerceScopeVisible for the three request shapes
// used by the catalog: a path, a subject, or a subject under an explicit path.
func (idx *publicCatalogScopeIndex) visible(pathID, subjectID string) bool {
	if !idx.publicVisibilitySupported || (pathID == "" && subjectID == "") {
		return false
	}
	if subjectID == "" {
		return idx.visiblePaths[pathID]
	}
	path, ok := idx.visibleSubjects[subjectID]
	if !ok {
		return false
	}
	return pathID == "" || path == pathID
}

func (idx *publicCatalogScopeIndex) courseVisible(courseID string) bool {
	if !idx.catalogAvailable {
		return false
	}
	scope, ok := idx.courses[courseID]
	if !ok || !scope.Eligible {
		return false
	}
	return idx.visible(scope.PathID, scope.SubjectID)
}

// validatePublicCatalogTargets mirrors validateProductTargets using the scope
// index already loaded for the page.
func (s *Service) validatePublicCatalogTargets(p commerce.Product, idx *publicCatalogScopeIndex) error {
	if p.ProductType == commerce.ProductCourse {
		if s.catalog == nil {
			return commerce.ErrConflict
		}
		scope, ok := idx.courses[p.CourseID]
		if !ok || !scope.Eligible {
			return commerce.ErrConflict
		}
		return nil
	}
	if p.Package == nil {
		return commerce.ErrConflict
	}
	items, err := normalizePackageItems(p.Package.Items)
	if err != nil {
		return err
	}
	for _, item := range items {
		switch item.ScopeType {
		case commerce.ScopeCourse:
			if s.catalog == nil {
				return commerce.ErrConflict
			}
			if scope, ok := idx.courses[item.CourseID]; !ok || !scope.Eligible {
				return commerce.ErrConflict
			}
		case commerce.ScopePath:
			if s.taxonomy == nil || !idx.validPaths[item.PathID] {
				return commerce.ErrConflict
			}
		case commerce.ScopeSubject:
			if s.taxonomy == nil || !idx.validSubjects[item.SubjectID] {
				return commerce.ErrConflict
			}
		}
	}
	return nil
}

// publicCatalogTargetsVisible mirrors publicTargetsVisible using the scope index.
func (s *Service) publicCatalogTargetsVisible(p commerce.Product, idx *publicCatalogScopeIndex) bool {
	if p.ProductType == commerce.ProductCourse {
		return idx.courseVisible(p.CourseID)
	}
	if p.Package == nil {
		return false
	}
	for _, item := range p.Package.Items {
		var visible bool
		switch item.ScopeType {
		case commerce.ScopePath:
			visible = idx.visible(item.PathID, "")
		case commerce.ScopeSubject:
			visible = idx.visible("", item.SubjectID)
		case commerce.ScopeCourse:
			visible = idx.courseVisible(item.CourseID)
		default:
			continue
		}
		if !visible {
			return false
		}
	}
	return true
}

// publicCatalogPackageMatchesScope mirrors publicPackageMatchesScope.
func (s *Service) publicCatalogPackageMatchesScope(p commerce.Product, pathID, subjectID string, requested commerce.ContentType, idx *publicCatalogScopeIndex) bool {
	if p.ProductType == commerce.ProductCourse || p.Package == nil {
		return false
	}
	for _, item := range p.Package.Items {
		coversType := requested == "" || item.ContentType == "" || item.ContentType == commerce.ContentAll || item.ContentType == requested
		switch item.ScopeType {
		case commerce.ScopeAll:
			return true
		case commerce.ScopeContentType:
			if coversType {
				return true
			}
		case commerce.ScopePath:
			if item.PathID == pathID && coversType {
				return true
			}
		case commerce.ScopeSubject:
			if !coversType {
				continue
			}
			if subjectID != "" {
				if item.SubjectID == subjectID {
					return true
				}
				continue
			}
			if idx.visible(pathID, item.SubjectID) {
				return true
			}
		}
	}
	return false
}

// publicCatalogProductMatchesPath mirrors publicProductMatchesPath.
func (s *Service) publicCatalogProductMatchesPath(p commerce.Product, pathID string, idx *publicCatalogScopeIndex) bool {
	if p.ProductType == commerce.ProductCourse {
		if s.catalog == nil {
			return false
		}
		scope, ok := idx.courses[p.CourseID]
		return ok && scope.Eligible && scope.PathID == pathID
	}
	if p.Package == nil {
		return false
	}
	for _, item := range p.Package.Items {
		switch item.ScopeType {
		case commerce.ScopePath:
			if item.PathID == pathID {
				return true
			}
		case commerce.ScopeSubject:
			if s.taxonomy != nil && idx.visible(pathID, item.SubjectID) {
				return true
			}
		case commerce.ScopeCourse:
			if s.catalog != nil {
				if scope, ok := idx.courses[item.CourseID]; ok && scope.Eligible && scope.PathID == pathID {
					return true
				}
			}
		}
	}
	return false
}

// publicCatalogProduct is the canonical storefront projection shared by both
// eligibility paths.
func publicCatalogProduct(p commerce.Product) commerce.PublicProduct {
	membership := p.Package != nil && p.Package.PackageKind == commerce.PackageMembership && len(p.Package.Items) > 0
	if membership {
		for _, item := range p.Package.Items {
			if item.ScopeType != commerce.ScopeAll && item.ScopeType != commerce.ScopeContentType {
				membership = false
				break
			}
		}
	}
	return commerce.PublicProduct{ID: p.ID, ProductType: p.ProductType, Name: p.Name, Description: p.Description, PriceMinor: p.PriceMinor, Currency: p.Currency, PublicMembership: membership, ContentTypes: publicContentTypes(p)}
}
