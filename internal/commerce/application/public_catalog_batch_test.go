package application

import (
	"context"
	"errors"
	"reflect"
	"testing"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

// The fixture below covers every branch of the storefront eligibility rules so
// the batched path and the original per-item path can be compared directly.
const (
	fxPath1       = "aaaaaaaa-0000-4000-8000-000000000001"
	fxPath2       = "aaaaaaaa-0000-4000-8000-000000000002"
	fxPathHidden  = "aaaaaaaa-0000-4000-8000-000000000003"
	fxPathInvalid = "aaaaaaaa-0000-4000-8000-000000000004"

	fxSubject1       = "bbbbbbbb-0000-4000-8000-000000000001"
	fxSubject2       = "bbbbbbbb-0000-4000-8000-000000000002"
	fxSubjectHidden  = "bbbbbbbb-0000-4000-8000-000000000003"
	fxSubjectInvalid = "bbbbbbbb-0000-4000-8000-000000000004"

	fxCourse1       = "cccccccc-0000-4000-8000-000000000001"
	fxCourse2       = "cccccccc-0000-4000-8000-000000000002"
	fxCourse3       = "cccccccc-0000-4000-8000-000000000003"
	fxCourseMissing = "cccccccc-0000-4000-8000-000000000009"

	fxMissingProduct = "ffffffff-0000-4000-8000-000000000001"
)

type fxCourse struct {
	PathID, SubjectID string
	Eligible          bool
}

type publicCatalogFixture struct {
	products        map[string]commerce.Product
	order           []string
	courses         map[string]fxCourse
	validPaths      map[string]bool
	validSubjects   map[string]bool
	visiblePaths    map[string]bool
	visibleSubjects map[string]string
}

func fixturePackage(id string, price int64, items ...commerce.PackageItem) commerce.Product {
	return commerce.Product{
		ID: id, Code: "CODE-" + id, ProductType: commerce.ProductPackage, Name: "name " + id, Description: "desc " + id,
		Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: price, Currency: "SAR", IsVisible: true,
		Package: &commerce.Package{ID: "pkg-" + id, ProductID: id, PackageKind: commerce.PackageBundle, Items: items},
	}
}

func newPublicCatalogFixture() *publicCatalogFixture {
	f := &publicCatalogFixture{
		products: map[string]commerce.Product{},
		courses: map[string]fxCourse{
			fxCourse1: {PathID: fxPath1, SubjectID: fxSubject1, Eligible: true},
			fxCourse2: {PathID: fxPath1, SubjectID: fxSubject1, Eligible: false},
			fxCourse3: {PathID: fxPath2, SubjectID: fxSubject2, Eligible: true},
		},
		validPaths:      map[string]bool{fxPath1: true, fxPath2: true, fxPathHidden: true},
		validSubjects:   map[string]bool{fxSubject1: true, fxSubject2: true, fxSubjectHidden: true},
		visiblePaths:    map[string]bool{fxPath1: true, fxPath2: true},
		visibleSubjects: map[string]string{fxSubject1: fxPath1, fxSubject2: fxPath2},
	}
	add := func(p commerce.Product) {
		f.products[p.ID] = p
		f.order = append(f.order, p.ID)
	}
	add(fixturePackage("10000000-0000-4000-8000-000000000001", 100, commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: fxSubject1, ContentType: commerce.ContentBanks}))
	add(fixturePackage("10000000-0000-4000-8000-000000000002", 200, commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: fxSubject1, ContentType: commerce.ContentTests}))
	add(fixturePackage("10000000-0000-4000-8000-000000000003", 300, commerce.PackageItem{ScopeType: commerce.ScopeCourse, CourseID: fxCourse1}))
	add(fixturePackage("10000000-0000-4000-8000-000000000004", 400, commerce.PackageItem{ScopeType: commerce.ScopeCourse, CourseID: fxCourse2}))
	add(fixturePackage("10000000-0000-4000-8000-000000000005", 500, commerce.PackageItem{ScopeType: commerce.ScopePath, PathID: fxPathHidden}))
	add(fixturePackage("10000000-0000-4000-8000-000000000006", 600, commerce.PackageItem{ScopeType: commerce.ScopePath, PathID: fxPathInvalid}))
	add(fixturePackage("10000000-0000-4000-8000-000000000007", 700, commerce.PackageItem{ScopeType: commerce.ScopeAll}))
	courseProduct := commerce.Product{
		ID: "10000000-0000-4000-8000-000000000008", Code: "COURSE-PRODUCT", ProductType: commerce.ProductCourse, Name: "course product",
		Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 800, Currency: "SAR", IsVisible: true, CourseID: fxCourse1,
	}
	add(courseProduct)
	membership := fixturePackage("10000000-0000-4000-8000-000000000009", 900, commerce.PackageItem{ScopeType: commerce.ScopeAll})
	membership.Package.PackageKind = commerce.PackageMembership
	add(membership)
	school := fixturePackage("10000000-0000-4000-8000-00000000000a", 1000, commerce.PackageItem{ScopeType: commerce.ScopeAll})
	school.Package.PackageKind = commerce.PackageSchool
	add(school)
	hidden := fixturePackage("10000000-0000-4000-8000-00000000000b", 1100, commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: fxSubject1, ContentType: commerce.ContentBanks})
	hidden.IsVisible = false
	add(hidden)
	inactive := fixturePackage("10000000-0000-4000-8000-00000000000c", 1200, commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: fxSubject1, ContentType: commerce.ContentBanks})
	inactive.Status = commerce.ProductInactive
	add(inactive)
	add(fixturePackage("10000000-0000-4000-8000-00000000000d", 1300, commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: fxSubjectHidden, ContentType: commerce.ContentBanks}))
	add(fixturePackage("10000000-0000-4000-8000-00000000000e", 1400, commerce.PackageItem{ScopeType: commerce.ScopePath, PathID: fxPath1, ContentType: commerce.ContentAll}))
	add(fixturePackage("10000000-0000-4000-8000-00000000000f", 1500, commerce.PackageItem{ScopeType: commerce.ScopeContentType, ContentType: commerce.ContentFoundation}))
	add(fixturePackage("10000000-0000-4000-8000-000000000010", 1600, commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: fxSubjectInvalid, ContentType: commerce.ContentBanks}))
	add(fixturePackage("10000000-0000-4000-8000-000000000011", 1700, commerce.PackageItem{ScopeType: commerce.ScopeCourse, CourseID: fxCourseMissing}))
	add(fixturePackage("10000000-0000-4000-8000-000000000012", 1800,
		commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: fxSubject1, ContentType: commerce.ContentBanks},
		commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: fxSubject2, ContentType: commerce.ContentBanks}))
	// A package row without a package and a free product are both skipped before
	// scope validation by the original loop and by the batched candidate filter.
	add(commerce.Product{
		ID: "10000000-0000-4000-8000-000000000013", Code: "NO-PACKAGE", ProductType: commerce.ProductPackage, Name: "no package",
		Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 1900, Currency: "SAR", IsVisible: true,
	})
	free := fixturePackage("10000000-0000-4000-8000-000000000014", 0, commerce.PackageItem{ScopeType: commerce.ScopeAll})
	free.AccessMode = commerce.AccessFree
	add(free)
	return f
}

type fixtureCallCounts struct {
	listCalls, scopedListCalls, getProductCalls int
	createCalls, updateCalls, offerCalls        int
	productBatchCalls, courseBatchCalls         int
	scopeCheckBatchCalls                        int
	courseScopeCalls, validScopeCalls           int
	visibleCalls                                int
}

// fixtureRepo implements the storefront reads used by PublicCatalog but NOT the
// optional batch contract, so it drives the original per-item eligibility path.
type fixtureRepo struct {
	Repository // unused Repository methods panic instead of silently succeeding
	f          *publicCatalogFixture
	counts     *fixtureCallCounts
}

func (r *fixtureRepo) page(page, limit int) commerce.PublicCatalogPage {
	offset := (page - 1) * limit
	out := commerce.PublicCatalogPage{Items: []commerce.PublicProduct{}, Page: page, Limit: limit}
	if offset >= len(r.f.order) {
		return out
	}
	end := offset + limit + 1
	if end > len(r.f.order) {
		end = len(r.f.order)
	}
	for _, id := range r.f.order[offset:end] {
		out.Items = append(out.Items, commerce.PublicProduct{ID: id})
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	return out
}

func (r *fixtureRepo) ListPublicCatalog(_ context.Context, page, limit int, _ string) (commerce.PublicCatalogPage, error) {
	r.counts.listCalls++
	return r.page(page, limit), nil
}

func (r *fixtureRepo) ListScopedPublicCatalog(_ context.Context, page, limit int, _, _ string, _ commerce.ContentType) (commerce.PublicCatalogPage, error) {
	r.counts.scopedListCalls++
	return r.page(page, limit), nil
}

func (r *fixtureRepo) GetProduct(_ context.Context, id string) (commerce.Product, error) {
	r.counts.getProductCalls++
	p, ok := r.f.products[id]
	if !ok {
		return commerce.Product{}, commerce.ErrNotFound
	}
	return p, nil
}

func (r *fixtureRepo) CreateProduct(_ context.Context, _ string, _ commerce.ProductWrite) (commerce.Product, error) {
	r.counts.createCalls++
	return r.f.products["10000000-0000-4000-8000-000000000001"], nil
}

func (r *fixtureRepo) UpdateProduct(_ context.Context, _ string, id string, _ int, _ commerce.ProductWrite) (commerce.Product, error) {
	r.counts.updateCalls++
	return r.f.products[id], nil
}

func (r *fixtureRepo) UpsertCourseOffer(_ context.Context, _ string, _ string, _ commerce.CourseOfferWrite) (commerce.Product, error) {
	r.counts.offerCalls++
	return r.f.products["10000000-0000-4000-8000-000000000008"], nil
}

// fixtureBatchRepo adds the optional batched reads on top of the same fixture.
type fixtureBatchRepo struct {
	*fixtureRepo
}

func (r *fixtureBatchRepo) GetProductsByIDs(_ context.Context, ids []string) (map[string]commerce.Product, error) {
	r.counts.productBatchCalls++
	out := make(map[string]commerce.Product, len(ids))
	for _, id := range ids {
		if p, ok := r.f.products[id]; ok {
			out[id] = p
		}
	}
	return out, nil
}

func (r *fixtureBatchRepo) ResolvePublicCatalogCourseScopes(_ context.Context, courseIDs []string) (map[string]PublicCatalogCourseScope, error) {
	r.counts.courseBatchCalls++
	out := make(map[string]PublicCatalogCourseScope, len(courseIDs))
	for _, id := range courseIDs {
		if c, ok := r.f.courses[id]; ok {
			out[id] = PublicCatalogCourseScope{PathID: c.PathID, SubjectID: c.SubjectID, Eligible: c.Eligible}
		}
	}
	return out, nil
}

func (r *fixtureBatchRepo) ResolvePublicCatalogScopeChecks(_ context.Context, pathIDs, subjectIDs []string) (PublicCatalogScopeChecks, error) {
	r.counts.scopeCheckBatchCalls++
	out := PublicCatalogScopeChecks{ValidPaths: map[string]bool{}, ValidSubjects: map[string]bool{}, VisiblePaths: map[string]bool{}, VisibleSubjects: map[string]string{}}
	for _, id := range pathIDs {
		if r.f.validPaths[id] {
			out.ValidPaths[id] = true
		}
		if r.f.visiblePaths[id] {
			out.VisiblePaths[id] = true
		}
	}
	for _, id := range subjectIDs {
		if r.f.validSubjects[id] {
			out.ValidSubjects[id] = true
		}
		if path, ok := r.f.visibleSubjects[id]; ok {
			out.VisibleSubjects[id] = path
		}
	}
	return out, nil
}

// fixtureCatalog is the per-item CourseCommerceScope resolver (content owner).
type fixtureCatalog struct {
	f     *publicCatalogFixture
	count *int
}

func (c fixtureCatalog) CourseCommerceScope(_ context.Context, courseID string) (string, string, bool, error) {
	*c.count++
	scope, ok := c.f.courses[courseID]
	if !ok {
		return "", "", false, commerce.ErrNotFound
	}
	return scope.PathID, scope.SubjectID, scope.Eligible, nil
}

// fixtureTaxonomy is the per-item TaxonomyResolver + PublicCatalogScopeResolver.
type fixtureTaxonomy struct {
	f      *publicCatalogFixture
	counts *fixtureCallCounts
}

func (t fixtureTaxonomy) ValidCommerceScope(_ context.Context, pathID, subjectID string) (bool, error) {
	t.counts.validScopeCalls++
	switch {
	case pathID != "" && subjectID == "":
		return t.f.validPaths[pathID], nil
	case pathID == "" && subjectID != "":
		return t.f.validSubjects[subjectID], nil
	default:
		return false, nil
	}
}

func (t fixtureTaxonomy) PublicCommerceScopeVisible(_ context.Context, pathID, subjectID string) (bool, error) {
	t.counts.visibleCalls++
	return fixtureVisible(t.f, pathID, subjectID), nil
}

func fixtureVisible(f *publicCatalogFixture, pathID, subjectID string) bool {
	if pathID == "" && subjectID == "" {
		return false
	}
	if subjectID == "" {
		return f.visiblePaths[pathID]
	}
	path, ok := f.visibleSubjects[subjectID]
	if !ok {
		return false
	}
	return pathID == "" || path == pathID
}

func newFixtureService(t *testing.T, batched bool) (*Service, *fixtureRepo, *fixtureCallCounts) {
	t.Helper()
	f := newPublicCatalogFixture()
	counts := &fixtureCallCounts{}
	repo := &fixtureRepo{f: f, counts: counts}
	var repoArg Repository = repo
	if batched {
		repoArg = &fixtureBatchRepo{fixtureRepo: repo}
	}
	return NewService(repoArg, fixtureCatalogWithCounter(f, counts), fixtureTaxonomy{f: f, counts: counts}, nil), repo, counts
}

func fixtureCatalogWithCounter(f *publicCatalogFixture, counts *fixtureCallCounts) CatalogResolver {
	return fixtureCatalog{f: f, count: &counts.courseScopeCalls}
}

func catalogIDs(page commerce.PublicCatalogPage) []string {
	ids := make([]string, 0, len(page.Items))
	for _, item := range page.Items {
		ids = append(ids, item.ID)
	}
	return ids
}

func TestPublicCatalogBatchedReadsMatchPerItemReads(t *testing.T) {
	type testCase struct {
		name        string
		page, limit int
		scope       []string
	}
	cases := []testCase{
		{"unfiltered first page", 1, 50, nil},
		{"path only", 1, 50, []string{fxPath1}},
		{"second path only", 1, 50, []string{fxPath2}},
		{"hidden path is not found", 1, 50, []string{fxPathHidden}},
		{"subject and content", 1, 50, []string{fxPath1, fxSubject1, string(commerce.ContentBanks)}},
		{"content only", 1, 50, []string{fxPath1, "", string(commerce.ContentFoundation)}},
		{"subject without content", 1, 50, []string{fxPath2, fxSubject2}},
		{"paged", 2, 3, []string{fxPath1}},
		{"page beyond rows", 9, 5, []string{fxPath1}},
		{"invalid scope kind", 1, 50, []string{fxPath1, "", string(commerce.ContentAll)}},
		{"subject without path", 1, 50, []string{"", fxSubject1}},
		{"malformed path", 1, 50, []string{"not-a-uuid"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			batchedService, _, batchCounts := newFixtureService(t, true)
			legacyService, _, legacyCounts := newFixtureService(t, false)
			got, gotErr := batchedService.PublicCatalog(context.Background(), tc.page, tc.limit, tc.scope...)
			want, wantErr := legacyService.PublicCatalog(context.Background(), tc.page, tc.limit, tc.scope...)
			if !errors.Is(gotErr, wantErr) {
				t.Fatalf("error mismatch: batched=%v legacy=%v", gotErr, wantErr)
			}
			if !reflect.DeepEqual(got, want) {
				t.Fatalf("page mismatch:\nbatched=%+v\nlegacy =%+v", got, want)
			}
			if batchCounts.getProductCalls != 0 {
				t.Fatalf("batched path called GetProduct %d times", batchCounts.getProductCalls)
			}
			if batchCounts.productBatchCalls > 1 || batchCounts.courseBatchCalls > 1 || batchCounts.scopeCheckBatchCalls > 1 {
				t.Fatalf("expected at most one batch call each, got %+v", batchCounts)
			}
			if batchCounts.validScopeCalls != 0 {
				t.Fatalf("batched path called ValidCommerceScope %d times", batchCounts.validScopeCalls)
			}
			if tc.scope != nil && len(tc.scope) > 0 && tc.scope[0] != "" {
				// Only the initial scope gate may use the owning public scope resolver.
				if batchCounts.visibleCalls > 1 {
					t.Fatalf("batched path called PublicCommerceScopeVisible %d times", batchCounts.visibleCalls)
				}
			}
			if legacyCounts.getProductCalls < batchCounts.getProductCalls {
				t.Fatalf("legacy path unexpectedly batched: %+v", legacyCounts)
			}
		})
	}
}

func TestPublicCatalogBatchedReadsProduceExpectedStorefront(t *testing.T) {
	service, _, counts := newFixtureService(t, true)
	page, err := service.PublicCatalog(context.Background(), 1, 50, fxPath1)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := catalogIDs(page), []string{
		"10000000-0000-4000-8000-000000000001",
		"10000000-0000-4000-8000-000000000002",
		"10000000-0000-4000-8000-000000000003",
		"10000000-0000-4000-8000-000000000008",
		"10000000-0000-4000-8000-00000000000e",
		"10000000-0000-4000-8000-000000000012",
	}; !reflect.DeepEqual(got, want) {
		t.Fatalf("path storefront changed: got=%v want=%v", got, want)
	}
	if counts.productBatchCalls != 1 || counts.courseBatchCalls != 1 || counts.scopeCheckBatchCalls != 1 || counts.getProductCalls != 0 {
		t.Fatalf("unexpected batched call profile: %+v", counts)
	}

	scoped, err := service.PublicCatalog(context.Background(), 1, 50, fxPath1, fxSubject1, string(commerce.ContentBanks))
	if err != nil {
		t.Fatal(err)
	}
	if got, want := catalogIDs(scoped), []string{
		"10000000-0000-4000-8000-000000000001",
		"10000000-0000-4000-8000-000000000007",
		"10000000-0000-4000-8000-000000000009",
		"10000000-0000-4000-8000-00000000000e",
		"10000000-0000-4000-8000-000000000012",
	}; !reflect.DeepEqual(got, want) {
		t.Fatalf("scoped storefront changed: got=%v want=%v", got, want)
	}
	var membershipSeen, allSeen bool
	for _, item := range scoped.Items {
		switch item.ID {
		case "10000000-0000-4000-8000-000000000009":
			membershipSeen = item.PublicMembership
		case "10000000-0000-4000-8000-00000000000e":
			for _, kind := range item.ContentTypes {
				allSeen = allSeen || kind == commerce.ContentAll
			}
		}
	}
	if !membershipSeen {
		t.Fatal("membership projection lost PublicMembership")
	}
	if !allSeen {
		t.Fatal("path/content-all projection lost ContentAll")
	}
}

func TestPublicCatalogBatchedReadsPropagateInvalidScopeType(t *testing.T) {
	f := newPublicCatalogFixture()
	bad := fixturePackage("10000000-0000-4000-8000-000000000021", 9000, commerce.PackageItem{ScopeType: "bogus"})
	f.products[bad.ID] = bad
	f.order = append(f.order, bad.ID)
	counts := &fixtureCallCounts{}
	legacy := &fixtureRepo{f: f, counts: counts}
	batched := &fixtureBatchRepo{fixtureRepo: legacy}
	legacySvc := NewService(legacy, fixtureCatalogWithCounter(f, counts), fixtureTaxonomy{f: f, counts: &fixtureCallCounts{}}, nil)
	batchedSvc := NewService(batched, fixtureCatalogWithCounter(f, counts), fixtureTaxonomy{f: f, counts: &fixtureCallCounts{}}, nil)
	_, legacyErr := legacySvc.PublicCatalog(context.Background(), 1, 50)
	_, batchedErr := batchedSvc.PublicCatalog(context.Background(), 1, 50)
	if !errors.Is(legacyErr, ErrInvalidInput) || !errors.Is(batchedErr, ErrInvalidInput) {
		t.Fatalf("invalid stored scope type must stay ErrInvalidInput: legacy=%v batched=%v", legacyErr, batchedErr)
	}
}

// validationOnlyTaxonomy implements ValidCommerceScope but not the public
// visibility contract, matching a taxonomy owner that has not adopted it yet.
type validationOnlyTaxonomy struct {
	f      *publicCatalogFixture
	counts *fixtureCallCounts
}

func (t validationOnlyTaxonomy) ValidCommerceScope(_ context.Context, pathID, subjectID string) (bool, error) {
	t.counts.validScopeCalls++
	switch {
	case pathID != "" && subjectID == "":
		return t.f.validPaths[pathID], nil
	case pathID == "" && subjectID != "":
		return t.f.validSubjects[subjectID], nil
	default:
		return false, nil
	}
}

func TestPublicCatalogBatchedReadsRespectMissingResolvers(t *testing.T) {
	cases := []struct {
		name     string
		catalog  func(*publicCatalogFixture, *fixtureCallCounts) CatalogResolver
		taxonomy func(*publicCatalogFixture, *fixtureCallCounts) TaxonomyResolver
	}{
		{"catalog and taxonomy nil", func(*publicCatalogFixture, *fixtureCallCounts) CatalogResolver { return nil }, func(*publicCatalogFixture, *fixtureCallCounts) TaxonomyResolver { return nil }},
		{"catalog nil", func(*publicCatalogFixture, *fixtureCallCounts) CatalogResolver { return nil }, func(f *publicCatalogFixture, c *fixtureCallCounts) TaxonomyResolver {
			return fixtureTaxonomy{f: f, counts: c}
		}},
		{"taxonomy without public visibility", func(f *publicCatalogFixture, c *fixtureCallCounts) CatalogResolver {
			return fixtureCatalogWithCounter(f, c)
		}, func(f *publicCatalogFixture, c *fixtureCallCounts) TaxonomyResolver {
			return validationOnlyTaxonomy{f: f, counts: c}
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := newPublicCatalogFixture()
			legacyCounts := &fixtureCallCounts{}
			batchCounts := &fixtureCallCounts{}
			legacyRepo := &fixtureRepo{f: f, counts: legacyCounts}
			batchRepo := &fixtureBatchRepo{fixtureRepo: &fixtureRepo{f: f, counts: batchCounts}}
			legacySvc := NewService(legacyRepo, tc.catalog(f, legacyCounts), tc.taxonomy(f, legacyCounts), nil)
			batchSvc := NewService(batchRepo, tc.catalog(f, batchCounts), tc.taxonomy(f, batchCounts), nil)
			for _, scope := range [][]string{
				{fxPath1},
				{fxPath1, fxSubject1, string(commerce.ContentBanks)},
				{},
			} {
				got, gotErr := batchSvc.PublicCatalog(context.Background(), 1, 50, scope...)
				want, wantErr := legacySvc.PublicCatalog(context.Background(), 1, 50, scope...)
				if !errors.Is(gotErr, wantErr) || !reflect.DeepEqual(got, want) {
					t.Fatalf("scope %v mismatch: batched=%+v err=%v legacy=%+v err=%v", scope, got, gotErr, want, wantErr)
				}
			}
			if batchCounts.getProductCalls != 0 {
				t.Fatalf("batched path called GetProduct %d times", batchCounts.getProductCalls)
			}
		})
	}
}
