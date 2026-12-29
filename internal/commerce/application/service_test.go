package application

import (
	"context"
	"errors"
	"testing"
	"time"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type repoStub struct {
	product      commerce.Product
	page         commerce.ProductPage
	entitlement  commerce.Entitlement
	entitlements commerce.EntitlementPage
	decision     commerce.AccessDecision
	lastUser     string
	lastSchools  []string
	lastCourse   string
	lastPath     string
	lastSubject  string
	lastGrant    commerce.EntitlementGrant
}

func (r *repoStub) ListProducts(context.Context, int, int, commerce.ProductType, commerce.ProductStatus, string) (commerce.ProductPage, error) {
	return r.page, nil
}
func (r *repoStub) GetProduct(context.Context, string) (commerce.Product, error) {
	return r.product, nil
}
func (r *repoStub) CreateProduct(context.Context, string, commerce.ProductWrite) (commerce.Product, error) {
	return r.product, nil
}
func (r *repoStub) UpdateProduct(context.Context, string, string, int, commerce.ProductWrite) (commerce.Product, error) {
	return r.product, nil
}
func (r *repoStub) UpsertCourseOffer(context.Context, string, string, commerce.CourseOfferWrite) (commerce.Product, error) {
	return r.product, nil
}
func (r *repoStub) ListEntitlements(context.Context, int, int, commerce.SubjectType, string) (commerce.EntitlementPage, error) {
	return r.entitlements, nil
}
func (r *repoStub) GrantEntitlement(_ context.Context, _ string, in commerce.EntitlementGrant) (commerce.Entitlement, error) {
	r.lastGrant = in
	return r.entitlement, nil
}
func (r *repoStub) RevokeEntitlement(context.Context, string, string, int, string) (commerce.Entitlement, error) {
	return r.entitlement, nil
}
func (r *repoStub) ResolveCourseAccess(_ context.Context, user string, schools []string, course, path, subject string) (commerce.AccessDecision, error) {
	r.lastUser = user
	r.lastSchools = append([]string(nil), schools...)
	r.lastCourse = course
	r.lastPath = path
	r.lastSubject = subject
	return r.decision, nil
}

type catalogStub struct {
	eligible          bool
	pathID, subjectID string
}

func (c catalogStub) CourseCommerceScope(context.Context, string) (string, string, bool, error) {
	return c.pathID, c.subjectID, c.eligible, nil
}

type taxonomyStub struct{ ok bool }

func (t taxonomyStub) ValidCommerceScope(context.Context, string, string) (bool, error) {
	return t.ok, nil
}

type schoolsStub struct{ ids []string }

func (s schoolsStub) ActiveSchoolIDsForUser(context.Context, string) ([]string, error) {
	return append([]string(nil), s.ids...), nil
}

func adminActor() identity.User {
	return identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
}
func studentActor() identity.User {
	return identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
}

func TestCourseProductRequiresCanonicalPublishedCourse(t *testing.T) {
	r := &repoStub{product: commerce.Product{ID: "p-1"}}
	s := NewService(r, catalogStub{eligible: false, pathID: "path-1", subjectID: "subject-1"}, taxonomyStub{ok: true}, schoolsStub{})
	_, err := s.CreateProduct(context.Background(), adminActor(), commerce.ProductWrite{
		Code: "COURSE-1", ProductType: commerce.ProductCourse, Name: "Course", Status: commerce.ProductActive,
		AccessMode: commerce.AccessPaid, PriceMinor: 12000, Currency: "SAR", CourseID: "course-1", IsVisible: true,
	})
	if !errors.Is(err, commerce.ErrConflict) {
		t.Fatalf("expected canonical course conflict, got %v", err)
	}
}

func TestPackageScopeIsValidatedWithoutCopyingContent(t *testing.T) {
	r := &repoStub{product: commerce.Product{ID: "pkg-1"}}
	s := NewService(r, catalogStub{eligible: true, pathID: "path-1", subjectID: "subject-1"}, taxonomyStub{ok: false}, schoolsStub{})
	_, err := s.CreateProduct(context.Background(), adminActor(), commerce.ProductWrite{
		Code: "PKG-1", ProductType: commerce.ProductPackage, Name: "Package", Status: commerce.ProductActive,
		AccessMode: commerce.AccessPaid, PriceMinor: 25000, Currency: "SAR", IsVisible: true,
		Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopePath, PathID: "path-1"}}},
	})
	if !errors.Is(err, commerce.ErrConflict) {
		t.Fatalf("expected taxonomy conflict, got %v", err)
	}
}

func TestPackageScopeTargetsRemainSpecific(t *testing.T) {
	for _, item := range []commerce.PackageItem{
		{ScopeType: commerce.ScopePath, PathID: "path-1"},
		{ScopeType: commerce.ScopeSubject, SubjectID: "subject-1"},
	} {
		items, err := normalizePackageItems([]commerce.PackageItem{item})
		if err != nil || len(items) != 1 || items[0] != item {
			t.Fatalf("specific package target changed: got %#v, %v", items, err)
		}
	}
	_, err := normalizePackageItems([]commerce.PackageItem{{ScopeType: commerce.ScopeAll, PathID: "path-1"}})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("global scope must not silently ignore a path restriction: %v", err)
	}
}

func TestPackageContentTypeCanBeRestrictedToPathOrSubject(t *testing.T) {
	for _, item := range []commerce.PackageItem{
		{ScopeType: commerce.ScopePath, PathID: "path-1", ContentType: commerce.ContentTests},
		{ScopeType: commerce.ScopeSubject, SubjectID: "subject-1", ContentType: commerce.ContentFoundation},
	} {
		items, err := normalizePackageItems([]commerce.PackageItem{item})
		if err != nil || len(items) != 1 || items[0] != item {
			t.Fatalf("scoped content restriction lost: got %#v, %v", items, err)
		}
		p := commerce.Product{ProductType: commerce.ProductPackage, Package: &commerce.Package{Items: items}}
		content := publicContentTypes(p)
		if len(content) != 1 || content[0] != item.ContentType {
			t.Fatalf("scoped content incorrectly presented as all: %#v", content)
		}
	}
}

func TestCourseAccessComposesActiveSchoolMemberships(t *testing.T) {
	r := &repoStub{decision: commerce.AccessDecision{Allowed: true, Configured: true, Reason: "school_entitlement"}}
	s := NewService(r, catalogStub{eligible: true, pathID: "path-1", subjectID: "subject-1"}, taxonomyStub{ok: true}, schoolsStub{ids: []string{"school-1", "school-2"}})
	out, err := s.CourseAccess(context.Background(), studentActor(), "course-1")
	if err != nil {
		t.Fatal(err)
	}
	if !out.Allowed || r.lastUser != "student-1" || r.lastCourse != "course-1" || r.lastPath != "path-1" || r.lastSubject != "subject-1" || len(r.lastSchools) != 2 {
		t.Fatalf("unexpected composed access: %#v repo=%#v", out, r)
	}
}

func TestManualGrantIsAdminOnlyAndServerOwned(t *testing.T) {
	now := time.Now().UTC()
	r := &repoStub{product: commerce.Product{ID: "course-product", Status: commerce.ProductActive}, entitlement: commerce.Entitlement{ID: "e-1"}}
	s := NewService(r, catalogStub{}, taxonomyStub{}, schoolsStub{})
	_, err := s.GrantManual(context.Background(), studentActor(), commerce.EntitlementGrant{SubjectType: commerce.SubjectUser, UserID: "student-1", ProductID: "course-product", IdempotencyKey: "grant-1"})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("student grant should be forbidden, got %v", err)
	}
	out, err := s.GrantManual(context.Background(), adminActor(), commerce.EntitlementGrant{SubjectType: commerce.SubjectUser, UserID: "student-1", ProductID: "course-product", StartsAt: &now, IdempotencyKey: "grant-1"})
	if err != nil || out.ID != "e-1" {
		t.Fatalf("admin grant failed %#v %v", out, err)
	}
	if r.lastGrant.SubjectType != commerce.SubjectUser || r.lastGrant.UserID != "student-1" || r.lastGrant.ProductID != "course-product" {
		t.Fatalf("unexpected grant %#v", r.lastGrant)
	}
}

func TestFreeProductMustHaveZeroPrice(t *testing.T) {
	r := &repoStub{}
	s := NewService(r, catalogStub{eligible: true}, taxonomyStub{ok: true}, schoolsStub{})
	_, err := s.CreateProduct(context.Background(), adminActor(), commerce.ProductWrite{Code: "COURSE-2", ProductType: commerce.ProductCourse, Name: "Free", Status: commerce.ProductActive, AccessMode: commerce.AccessFree, PriceMinor: 1, Currency: "SAR", CourseID: "course-2"})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid free price, got %v", err)
	}
}

func TestUpsertCourseOfferAuthorizationAndValidation(t *testing.T) {
	r := &repoStub{product: commerce.Product{ID: "prod-1", PriceMinor: 5000, Currency: "SAR", AccessMode: commerce.AccessPaid}}
	s := NewService(r, catalogStub{}, taxonomyStub{}, schoolsStub{})
	rev0 := 0
	const courseID = "00000000-0000-4000-8000-000000000001"

	if _, err := s.UpsertCourseOffer(context.Background(), studentActor(), courseID, commerce.CourseOfferWrite{
		AccessMode: commerce.AccessPaid, PriceMinor: 5000, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true, ExpectedOfferRevision: &rev0,
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden for non-admin, got %v", err)
	}
	if _, err := s.UpsertCourseOffer(context.Background(), adminActor(), courseID, commerce.CourseOfferWrite{
		AccessMode: commerce.AccessPaid, PriceMinor: 5000, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true,
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput when expectedOfferRevision is missing, got %v", err)
	}
	if _, err := s.UpsertCourseOffer(context.Background(), adminActor(), courseID, commerce.CourseOfferWrite{
		AccessMode: commerce.AccessPaid, PriceMinor: 0, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true, ExpectedOfferRevision: &rev0,
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for zero paid price, got %v", err)
	}
	if _, err := s.UpsertCourseOffer(context.Background(), adminActor(), courseID, commerce.CourseOfferWrite{
		AccessMode: commerce.AccessFree, PriceMinor: 500, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true, ExpectedOfferRevision: &rev0,
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for non-zero free price, got %v", err)
	}
	if _, err := s.UpsertCourseOffer(context.Background(), adminActor(), "invalid-course-id", commerce.CourseOfferWrite{
		AccessMode: commerce.AccessPaid, PriceMinor: 5000, Status: commerce.ProductActive, ExpectedOfferRevision: &rev0,
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid course ID: got %v, want ErrInvalidInput", err)
	}
	out, err := s.UpsertCourseOffer(context.Background(), adminActor(), courseID, commerce.CourseOfferWrite{
		AccessMode: commerce.AccessPaid, PriceMinor: 5000, Status: commerce.ProductActive, IsVisible: true, ExpectedOfferRevision: &rev0,
	})
	if err != nil || out.ID != "prod-1" {
		t.Fatalf("expected valid UpsertCourseOffer, got %+v err=%v", out, err)
	}
}

func (s schoolsStub) ActiveSchoolIDsForLicensedContent(ctx context.Context, userID, _, _ string) ([]string, error) {
	return s.ActiveSchoolIDsForUser(ctx, userID)
}

func (s schoolsStub) IsActiveSchoolForCommerce(context.Context, string) (bool, error) {
	return true, nil
}

type inactiveSchoolGrantResolver struct{ schoolsStub }

func (inactiveSchoolGrantResolver) IsActiveSchoolForCommerce(context.Context, string) (bool, error) {
	return false, nil
}
func TestManualSchoolGrantRequiresActiveSchool(t *testing.T) {
	r := &repoStub{product: commerce.Product{ID: "package", Status: commerce.ProductActive}}
	s := NewService(r, catalogStub{}, taxonomyStub{}, inactiveSchoolGrantResolver{})
	_, err := s.GrantManual(context.Background(), adminActor(), commerce.EntitlementGrant{SubjectType: commerce.SubjectSchool, SchoolID: "school", ProductID: "package", IdempotencyKey: "school-grant"})
	if !errors.Is(err, commerce.ErrConflict) || r.lastGrant.SchoolID != "" {
		t.Fatalf("archived school grant was accepted: %v", err)
	}
}
