package postgres

import (
	"context"
	"fmt"
	"os"
	"reflect"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	taxonomypg "github.com/nasef6464/almeaago/internal/taxonomy/repository/postgres"
)

// Query-count and owner-resolver parity proof for the batched PublicCatalog.
// It runs against a disposable local PostgreSQL via COMMERCE_JOURNEY_TEST_DATABASE_URL
// (the variable used by the other commerce Postgres integration tests).

type catalogSQLTrace struct {
	mu   sync.Mutex
	sqls []string
}

func (l *catalogSQLTrace) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	l.mu.Lock()
	l.sqls = append(l.sqls, data.SQL)
	l.mu.Unlock()
	return ctx
}

func (l *catalogSQLTrace) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func (l *catalogSQLTrace) reset() {
	l.mu.Lock()
	l.sqls = nil
	l.mu.Unlock()
}

func (l *catalogSQLTrace) total() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.sqls)
}

const (
	pcPathRoot          = "d0000000-0000-4000-8000-000000000001"
	pcPathHidden        = "d0000000-0000-4000-8000-000000000002"
	pcPathInactive      = "d0000000-0000-4000-8000-000000000003"
	pcPathOther         = "d0000000-0000-4000-8000-000000000004"
	pcPathChildInactive = "d0000000-0000-4000-8000-000000000005"
	pcPathChildHidden   = "d0000000-0000-4000-8000-000000000006"
	pcPathMissing       = "d0000000-0000-4000-8000-0000000000ff"

	pcLevel       = "d0000000-0000-4000-8000-000000000011"
	pcLevelHidden = "d0000000-0000-4000-8000-000000000012"

	pcSubject            = "d0000000-0000-4000-8000-000000000021"
	pcSubjectHidden      = "d0000000-0000-4000-8000-000000000022"
	pcSubjectInactive    = "d0000000-0000-4000-8000-000000000023"
	pcSubjectOther       = "d0000000-0000-4000-8000-000000000024"
	pcSubjectChildHidden = "d0000000-0000-4000-8000-000000000025"
	pcSubjectMissing     = "d0000000-0000-4000-8000-0000000000fe"

	pcCourse        = "d0000000-0000-4000-8000-000000000031"
	pcCourseDraft   = "d0000000-0000-4000-8000-000000000032"
	pcCourseHidden  = "d0000000-0000-4000-8000-000000000033"
	pcCourseOther   = "d0000000-0000-4000-8000-000000000034"
	pcCourseMissing = "d0000000-0000-4000-8000-0000000000fd"
)

func newPublicCatalogBatchDB(t *testing.T) (*pgxpool.Pool, *catalogSQLTrace, context.Context) {
	t.Helper()
	dsn := os.Getenv("COMMERCE_JOURNEY_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("use a disposable local database via COMMERCE_JOURNEY_TEST_DATABASE_URL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	t.Cleanup(cancel)
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1 // temp tables live on the single pooled connection
	trace := &catalogSQLTrace{}
	cfg.ConnConfig.Tracer = trace
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	for _, table := range []string{"commerce_products", "commerce_packages", "commerce_package_items", "courses", "paths", "subjects", "levels"} {
		if _, err := db.Exec(ctx, fmt.Sprintf("CREATE TEMP TABLE %s (LIKE public.%s INCLUDING ALL)", table, table)); err != nil {
			t.Fatalf("create temp table %s: %v", table, err)
		}
	}
	return db, trace, ctx
}

func seedPublicCatalogBatchTaxonomy(t *testing.T, ctx context.Context, db *pgxpool.Pool) {
	t.Helper()
	statements := []string{
		`INSERT INTO paths(id,code,name,parent_path_id,status,presentation) VALUES
		 ('` + pcPathRoot + `','ROOT','Root',NULL,'active','{}'),
		 ('` + pcPathHidden + `','HIDDEN','Hidden',NULL,'active','{"isVisible":false}'),
		 ('` + pcPathInactive + `','INACTIVE','Inactive',NULL,'inactive','{}'),
		 ('` + pcPathOther + `','OTHER','Other',NULL,'active','{}'),
		 ('` + pcPathChildInactive + `','CHILD-INACTIVE','Child inactive','` + pcPathInactive + `','active','{}'),
		 ('` + pcPathChildHidden + `','CHILD-HIDDEN','Child hidden','` + pcPathHidden + `','active','{}')`,
		`INSERT INTO levels(id,path_id,code,name,status,presentation) VALUES
		 ('` + pcLevel + `','` + pcPathRoot + `','L1','Level 1','active','{}'),
		 ('` + pcLevelHidden + `','` + pcPathRoot + `','L2','Level 2','active','{"isVisible":false}')`,
		`INSERT INTO subjects(id,path_id,level_id,code,name,status,presentation) VALUES
		 ('` + pcSubject + `','` + pcPathRoot + `','` + pcLevel + `','SUB1','Subject 1','active','{}'),
		 ('` + pcSubjectHidden + `','` + pcPathRoot + `','` + pcLevelHidden + `','SUBH','Hidden subject','active','{}'),
		 ('` + pcSubjectInactive + `','` + pcPathRoot + `',NULL,'SUBI','Inactive subject','inactive','{}'),
		 ('` + pcSubjectOther + `','` + pcPathOther + `',NULL,'SUBO','Other subject','active','{}'),
		 ('` + pcSubjectChildHidden + `','` + pcPathChildHidden + `',NULL,'SUBCH','Child hidden subject','active','{}')`,
		`INSERT INTO courses(id,path_id,subject_id,title,workflow_status,is_published,is_visible) VALUES
		 ('` + pcCourse + `','` + pcPathRoot + `','` + pcSubject + `','Published course','approved',true,true),
		 ('` + pcCourseDraft + `','` + pcPathRoot + `','` + pcSubject + `','Draft course','draft',false,true),
		 ('` + pcCourseHidden + `','` + pcPathRoot + `','` + pcSubject + `','Hidden course','approved',true,false),
		 ('` + pcCourseOther + `','` + pcPathOther + `','` + pcSubjectOther + `','Other course','approved',true,true)`,
	}
	for _, statement := range statements {
		if _, err := db.Exec(ctx, statement); err != nil {
			t.Fatalf("seed taxonomy: %v\n%s", err, statement)
		}
	}
}

// seedPublicCatalogPackage inserts a package product with exactly one scope item.
func seedPublicCatalogPackage(t *testing.T, ctx context.Context, db *pgxpool.Pool, index int, price int64, kind commerce.PackageKind, item commerce.PackageItem) string {
	t.Helper()
	productID := fmt.Sprintf("e0000000-0000-4000-8000-%012d", index)
	packageID := fmt.Sprintf("e1000000-0000-4000-8000-%012d", index)
	code := fmt.Sprintf("CAT-PKG-%03d", index)
	if _, err := db.Exec(ctx, `INSERT INTO commerce_products(id,code,product_type,name,description,status,access_mode,price_minor,currency,is_visible)
		VALUES($1::uuid,$2,'package',$3,'','active','paid',$4,'SAR',true)`, productID, code, "Catalog "+code, price); err != nil {
		t.Fatalf("insert product %s: %v", code, err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO commerce_packages(id,product_id,package_kind) VALUES($1::uuid,$2::uuid,$3)`, packageID, productID, string(kind)); err != nil {
		t.Fatalf("insert package %s: %v", code, err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO commerce_package_items(package_id,scope_type,course_id,path_id,subject_id,content_type)
		VALUES($1::uuid,$2,NULLIF($3,'')::uuid,NULLIF($4,'')::uuid,NULLIF($5,'')::uuid,NULLIF($6,''))`,
		packageID, string(item.ScopeType), item.CourseID, item.PathID, item.SubjectID, string(item.ContentType)); err != nil {
		t.Fatalf("insert package item %s: %v", code, err)
	}
	return productID
}

// seedPublicCatalogBatchProducts returns the IDs of products that must be eligible
// for the root path catalog: subject packages (banks), a course package, a path
// package and a published course product.
func seedPublicCatalogBatchProducts(t *testing.T, ctx context.Context, db *pgxpool.Pool, subjectPackages int) []string {
	t.Helper()
	var eligible []string
	for i := 1; i <= subjectPackages; i++ {
		eligible = append(eligible, seedPublicCatalogPackage(t, ctx, db, i, int64(i*100), commerce.PackageBundle,
			commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: pcSubject, ContentType: commerce.ContentBanks}))
	}
	eligible = append(eligible, seedPublicCatalogPackage(t, ctx, db, 101, 7000, commerce.PackageBundle,
		commerce.PackageItem{ScopeType: commerce.ScopeCourse, CourseID: pcCourse}))
	eligible = append(eligible, seedPublicCatalogPackage(t, ctx, db, 102, 7100, commerce.PackageBundle,
		commerce.PackageItem{ScopeType: commerce.ScopePath, PathID: pcPathRoot, ContentType: commerce.ContentAll}))
	courseProductID := "e0000000-0000-4000-8000-000000000103"
	if _, err := db.Exec(ctx, `INSERT INTO commerce_products(id,code,product_type,name,description,status,access_mode,price_minor,currency,course_id,is_visible)
		VALUES($1::uuid,'CAT-COURSE-103','course','Catalog course','','active','paid',7200,'SAR',$2::uuid,true)`, courseProductID, pcCourse); err != nil {
		t.Fatalf("insert course product: %v", err)
	}
	eligible = append(eligible, courseProductID)
	// Ineligible rows: draft/hidden courses, hidden subject/path, hidden product.
	for _, ineligible := range []struct {
		index int
		price int64
		item  commerce.PackageItem
	}{
		{201, 8000, commerce.PackageItem{ScopeType: commerce.ScopeCourse, CourseID: pcCourseDraft}},
		{202, 8100, commerce.PackageItem{ScopeType: commerce.ScopeCourse, CourseID: pcCourseHidden}},
		{203, 8200, commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: pcSubjectHidden, ContentType: commerce.ContentBanks}},
		{204, 8300, commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: pcSubjectInactive, ContentType: commerce.ContentBanks}},
		{205, 8400, commerce.PackageItem{ScopeType: commerce.ScopePath, PathID: pcPathHidden}},
		{206, 8500, commerce.PackageItem{ScopeType: commerce.ScopePath, PathID: pcPathInactive}},
	} {
		seedPublicCatalogPackage(t, ctx, db, ineligible.index, ineligible.price, commerce.PackageBundle, ineligible.item)
	}
	hiddenID := seedPublicCatalogPackage(t, ctx, db, 208, 8700, commerce.PackageBundle,
		commerce.PackageItem{ScopeType: commerce.ScopeAll})
	if _, err := db.Exec(ctx, `UPDATE commerce_products SET is_visible=false WHERE id=$1::uuid`, hiddenID); err != nil {
		t.Fatalf("hide product: %v", err)
	}
	freeID := seedPublicCatalogPackage(t, ctx, db, 209, 0, commerce.PackageBundle,
		commerce.PackageItem{ScopeType: commerce.ScopeAll})
	if _, err := db.Exec(ctx, `UPDATE commerce_products SET access_mode='free' WHERE id=$1::uuid`, freeID); err != nil {
		t.Fatalf("free product: %v", err)
	}
	return eligible
}

// publicCatalogSingleRepo hides PublicCatalogBatchRepository so the original
// per-row code path runs against the same database and resolvers.
type publicCatalogSingleRepo struct {
	commerceapp.Repository
	repo *Repository
}

func (r publicCatalogSingleRepo) ListPublicCatalog(ctx context.Context, page, limit int, pathID string) (commerce.PublicCatalogPage, error) {
	return r.repo.ListPublicCatalog(ctx, page, limit, pathID)
}

func (r publicCatalogSingleRepo) ListScopedPublicCatalog(ctx context.Context, page, limit int, pathID, subjectID string, contentType commerce.ContentType) (commerce.PublicCatalogPage, error) {
	return r.repo.ListScopedPublicCatalog(ctx, page, limit, pathID, subjectID, contentType)
}

func (r publicCatalogSingleRepo) GetProduct(ctx context.Context, id string) (commerce.Product, error) {
	return r.repo.GetProduct(ctx, id)
}

func TestPublicCatalogBatchedQueryCountPostgres(t *testing.T) {
	db, trace, ctx := newPublicCatalogBatchDB(t)
	seedPublicCatalogBatchTaxonomy(t, ctx, db)
	eligible := seedPublicCatalogBatchProducts(t, ctx, db, 4)
	if len(eligible) != 7 {
		t.Fatalf("unexpected eligible fixture size: %d", len(eligible))
	}

	commerceRepo := New(db, nil)
	contentRepo := contentpg.New(db, nil)
	taxonomyRepo := taxonomypg.New(db)
	batched := commerceapp.NewService(commerceRepo, contentRepo, taxonomyRepo, nil)
	legacy := commerceapp.NewService(publicCatalogSingleRepo{repo: commerceRepo}, contentRepo, taxonomyRepo, nil)

	measure := func(s *commerceapp.Service, scope ...string) (commerce.PublicCatalogPage, int) {
		t.Helper()
		trace.reset()
		page, err := s.PublicCatalog(ctx, 1, 50, scope...)
		if err != nil {
			t.Fatalf("PublicCatalog(%v): %v", scope, err)
		}
		return page, trace.total()
	}

	batchedPage, batchedQueries := measure(batched, pcPathRoot)
	legacyPage, legacyQueries := measure(legacy, pcPathRoot)
	if !reflect.DeepEqual(batchedPage, legacyPage) {
		t.Fatalf("batched page differs from per-item page:\nbatched=%+v\nlegacy =%+v", batchedPage, legacyPage)
	}
	if got := len(batchedPage.Items); got != len(eligible) {
		t.Fatalf("eligible storefront size = %d, want %d: %+v", got, len(eligible), batchedPage.Items)
	}
	if batchedQueries > 8 {
		t.Fatalf("batched catalog issued %d queries; expected a small fixed statement count", batchedQueries)
	}
	if legacyQueries <= batchedQueries*3 {
		t.Fatalf("legacy path should be N+1: batched=%d legacy=%d", batchedQueries, legacyQueries)
	}
	t.Logf("path catalog: batched=%d queries legacy=%d queries for %d products", batchedQueries, legacyQueries, len(eligible))

	// Growing the page must not grow the batched statement count.
	for i := 5; i <= 10; i++ {
		seedPublicCatalogPackage(t, ctx, db, i, int64(i*100), commerce.PackageBundle,
			commerce.PackageItem{ScopeType: commerce.ScopeSubject, SubjectID: pcSubject, ContentType: commerce.ContentBanks})
	}
	batchedGrown, batchedGrownQueries := measure(batched, pcPathRoot)
	legacyGrown, legacyGrownQueries := measure(legacy, pcPathRoot)
	if !reflect.DeepEqual(batchedGrown, legacyGrown) {
		t.Fatalf("grown batched page differs from per-item page:\nbatched=%+v\nlegacy =%+v", batchedGrown, legacyGrown)
	}
	if len(batchedGrown.Items) != len(eligible)+6 {
		t.Fatalf("grown page size = %d, want %d", len(batchedGrown.Items), len(eligible)+6)
	}
	if batchedGrownQueries != batchedQueries {
		t.Fatalf("batched query count grew with page size: before=%d after=%d", batchedQueries, batchedGrownQueries)
	}
	if legacyGrownQueries <= legacyQueries {
		t.Fatalf("legacy query count should grow with page size: before=%d after=%d", legacyQueries, legacyGrownQueries)
	}
	t.Logf("grown path catalog: batched=%d queries legacy=%d queries for %d products", batchedGrownQueries, legacyGrownQueries, len(batchedGrown.Items))

	// Scoped and unfiltered requests keep the same batched shape and semantics.
	for _, scope := range [][]string{
		{pcPathRoot, pcSubject, string(commerce.ContentBanks)},
		{pcPathRoot, "", string(commerce.ContentFoundation)},
		{},
	} {
		batchedScope, batchedScopeQueries := measure(batched, scope...)
		legacyScope, legacyScopeQueries := measure(legacy, scope...)
		if !reflect.DeepEqual(batchedScope, legacyScope) {
			t.Fatalf("scoped batched page differs for %v:\nbatched=%+v\nlegacy =%+v", scope, batchedScope, legacyScope)
		}
		if batchedScopeQueries > 8 {
			t.Fatalf("scoped batched queries = %d for %v", batchedScopeQueries, scope)
		}
		if legacyScopeQueries <= batchedScopeQueries {
			t.Fatalf("scoped legacy queries = %d, batched = %d for %v", legacyScopeQueries, batchedScopeQueries, scope)
		}
		t.Logf("scope %v: batched=%d legacy=%d queries", scope, batchedScopeQueries, legacyScopeQueries)
	}
}

func TestPublicCatalogBatchScopeChecksMatchOwnerResolversPostgres(t *testing.T) {
	db, _, ctx := newPublicCatalogBatchDB(t)
	seedPublicCatalogBatchTaxonomy(t, ctx, db)
	commerceRepo := New(db, nil)
	contentRepo := contentpg.New(db, nil)
	taxonomyRepo := taxonomypg.New(db)

	paths := []string{pcPathRoot, pcPathHidden, pcPathInactive, pcPathOther, pcPathChildInactive, pcPathChildHidden, pcPathMissing}
	subjects := []string{pcSubject, pcSubjectHidden, pcSubjectInactive, pcSubjectOther, pcSubjectChildHidden, pcSubjectMissing}
	courses := []string{pcCourse, pcCourseDraft, pcCourseHidden, pcCourseOther, pcCourseMissing}

	coursesBatch, err := commerceRepo.ResolvePublicCatalogCourseScopes(ctx, courses)
	if err != nil {
		t.Fatalf("ResolvePublicCatalogCourseScopes: %v", err)
	}
	if len(coursesBatch) != 4 {
		t.Fatalf("course batch size = %d, want 4 (missing course absent)", len(coursesBatch))
	}
	for _, id := range courses {
		pathID, subjectID, eligible, singleErr := contentRepo.CourseCommerceScope(ctx, id)
		got, ok := coursesBatch[id]
		if singleErr != nil {
			// The owner resolver returns its own not-found error for a missing row;
			// the batch query simply omits it. Production FK constraints make a
			// referenced course impossible, so only existence parity matters here.
			if ok {
				t.Fatalf("course %s failed in owner resolver (%v) but leaked into batch: %+v", id, singleErr, got)
			}
			continue
		}
		want := commerceapp.PublicCatalogCourseScope{PathID: pathID, SubjectID: subjectID, Eligible: eligible}
		if !ok || got != want {
			t.Fatalf("course %s batch=%+v want=%+v (present=%v)", id, got, want, ok)
		}
	}

	checks, err := commerceRepo.ResolvePublicCatalogScopeChecks(ctx, paths, subjects)
	if err != nil {
		t.Fatalf("ResolvePublicCatalogScopeChecks: %v", err)
	}
	for _, id := range paths {
		want, singleErr := taxonomyRepo.ValidCommerceScope(ctx, id, "")
		if singleErr != nil {
			t.Fatalf("ValidCommerceScope(path %s): %v", id, singleErr)
		}
		if checks.ValidPaths[id] != want {
			t.Fatalf("valid path %s batch=%v want=%v", id, checks.ValidPaths[id], want)
		}
		want, singleErr = taxonomyRepo.PublicCommerceScopeVisible(ctx, id, "")
		if singleErr != nil {
			t.Fatalf("PublicCommerceScopeVisible(path %s): %v", id, singleErr)
		}
		if checks.VisiblePaths[id] != want {
			t.Fatalf("visible path %s batch=%v want=%v", id, checks.VisiblePaths[id], want)
		}
	}
	for _, id := range subjects {
		want, singleErr := taxonomyRepo.ValidCommerceScope(ctx, "", id)
		if singleErr != nil {
			t.Fatalf("ValidCommerceScope(subject %s): %v", id, singleErr)
		}
		if checks.ValidSubjects[id] != want {
			t.Fatalf("valid subject %s batch=%v want=%v", id, checks.ValidSubjects[id], want)
		}
		want, singleErr = taxonomyRepo.PublicCommerceScopeVisible(ctx, "", id)
		if singleErr != nil {
			t.Fatalf("PublicCommerceScopeVisible(subject %s): %v", id, singleErr)
		}
		_, visible := checks.VisibleSubjects[id]
		if visible != want {
			t.Fatalf("visible subject %s batch=%v want=%v", id, visible, want)
		}
	}
	// Every path/subject pair the catalog can check: path only, subject only and
	// subject under an explicit path (including a mismatched path).
	for _, pathID := range paths {
		for _, subjectID := range subjects {
			want, singleErr := taxonomyRepo.PublicCommerceScopeVisible(ctx, pathID, subjectID)
			if singleErr != nil {
				t.Fatalf("PublicCommerceScopeVisible(%s,%s): %v", pathID, subjectID, singleErr)
			}
			got := checks.VisiblePaths[pathID] && checks.VisibleSubjects[subjectID] == pathID
			if subjectID == "" {
				got = checks.VisiblePaths[pathID]
			}
			if pathID == "" {
				_, got = checks.VisibleSubjects[subjectID]
			}
			if got != want {
				t.Fatalf("pair (%s,%s) batch=%v want=%v", pathID, subjectID, got, want)
			}
		}
	}
}
