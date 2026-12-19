package application

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"reflect"
	"sync"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	"github.com/nasef6464/almeaago/internal/platform/cache"
)

// fakePublicCatalogCache is an in-memory PublicCatalogCacheStore. It records
// calls and can fail each operation independently to prove fallback behavior.
type fakePublicCatalogCache struct {
	mu      sync.Mutex
	values  map[string][]byte
	ttls    map[string]time.Duration
	getErr  error
	setErr  error
	incrErr error
	gets    int
	sets    int
	incrs   int
}

func newFakePublicCatalogCache() *fakePublicCatalogCache {
	return &fakePublicCatalogCache{values: map[string][]byte{}, ttls: map[string]time.Duration{}}
}

func (c *fakePublicCatalogCache) GetJSON(_ context.Context, key string, dst any) (bool, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.gets++
	if c.getErr != nil {
		return false, c.getErr
	}
	raw, ok := c.values[key]
	if !ok {
		return false, nil
	}
	if err := json.Unmarshal(raw, dst); err != nil {
		return false, err
	}
	return true, nil
}

func (c *fakePublicCatalogCache) SetJSON(_ context.Context, key string, val any, ttl time.Duration) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.sets++
	if c.setErr != nil {
		return c.setErr
	}
	raw, err := json.Marshal(val)
	if err != nil {
		return err
	}
	c.values[key] = raw
	c.ttls[key] = ttl
	return nil
}

func (c *fakePublicCatalogCache) Incr(_ context.Context, key string) (int64, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.incrs++
	if c.incrErr != nil {
		return 0, c.incrErr
	}
	var current int64
	if raw, ok := c.values[key]; ok {
		_ = json.Unmarshal(raw, &current)
	}
	current++
	raw, _ := json.Marshal(current)
	c.values[key] = raw
	return current, nil
}

func (c *fakePublicCatalogCache) pageKeyCount() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	count := 0
	for key := range c.values {
		if key != PublicCatalogCacheGenerationKey {
			count++
		}
	}
	return count
}

func cachedFixtureService(t *testing.T) (*Service, *fixtureCallCounts, *fakePublicCatalogCache) {
	t.Helper()
	service, _, counts := newFixtureService(t, true)
	fake := newFakePublicCatalogCache()
	service.WithPublicCatalogCacheStore(fake)
	return service, counts, fake
}

func TestPublicCatalogCacheConstants(t *testing.T) {
	if publicCatalogCacheTTL < 60*time.Second || publicCatalogCacheTTL > 120*time.Second {
		t.Fatalf("cache TTL must stay short-lived (60-120s), got %v", publicCatalogCacheTTL)
	}
	if PublicCatalogCacheGenerationKey != "almeaa:cache:commerce:public-catalog:v1:generation" {
		t.Fatalf("unexpected generation key: %s", PublicCatalogCacheGenerationKey)
	}
	if got := publicCatalogPageCacheKey(7, 2, 50, fxPath1, fxSubject1, commerce.ContentBanks); got != "almeaa:cache:commerce:public-catalog:v1:page:7:page=2:limit=50:path="+fxPath1+":subject="+fxSubject1+":content=banks" {
		t.Fatalf("unexpected page key: %s", got)
	}
}

func TestPublicCatalogCacheHitSkipsRepositoryAndScopes(t *testing.T) {
	ctx := context.Background()
	service, counts, fake := cachedFixtureService(t)
	first, err := service.PublicCatalog(ctx, 1, 50, fxPath1, fxSubject1, string(commerce.ContentBanks))
	if err != nil {
		t.Fatal(err)
	}
	if counts.listCalls != 0 || counts.scopedListCalls != 1 {
		t.Fatalf("expected one scoped list read, got %+v", counts)
	}
	if counts.productBatchCalls != 1 || counts.courseBatchCalls != 1 || counts.scopeCheckBatchCalls != 1 {
		t.Fatalf("expected one batched scope read each, got %+v", counts)
	}
	if counts.visibleCalls != 1 {
		t.Fatalf("expected the initial scope gate once, got %d", counts.visibleCalls)
	}
	snapshot := *counts
	second, err := service.PublicCatalog(ctx, 1, 50, fxPath1, fxSubject1, string(commerce.ContentBanks))
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(first, second) {
		t.Fatalf("cached page differs:\nfirst =%+v\nsecond=%+v", first, second)
	}
	if *counts != snapshot {
		t.Fatalf("cache hit reached repository/resolvers: before=%+v after=%+v", snapshot, *counts)
	}
	if fake.pageKeyCount() != 1 {
		t.Fatalf("expected one cached page entry, got %d", fake.pageKeyCount())
	}
	for key, ttl := range fake.ttls {
		if key == PublicCatalogCacheGenerationKey {
			continue
		}
		if ttl != publicCatalogCacheTTL {
			t.Fatalf("page entry TTL = %v, want %v", ttl, publicCatalogCacheTTL)
		}
	}
}

func TestPublicCatalogCacheSeparatesPagesAndScopes(t *testing.T) {
	ctx := context.Background()
	service, counts, _ := cachedFixtureService(t)
	queries := [][]any{
		{1, 50, fxPath1},
		{2, 50, fxPath1},
		{1, 10, fxPath1},
		{1, 50, fxPath2},
		{1, 50, fxPath1, fxSubject1, string(commerce.ContentBanks)},
		{1, 50, fxPath1, "", string(commerce.ContentFoundation)},
	}
	for _, query := range queries {
		scope := make([]string, 0, 3)
		for _, value := range query[2:] {
			scope = append(scope, value.(string))
		}
		if _, err := service.PublicCatalog(ctx, query[0].(int), query[1].(int), scope...); err != nil {
			t.Fatalf("query %v: %v", query, err)
		}
	}
	reads := counts.listCalls + counts.scopedListCalls
	if reads != len(queries) {
		t.Fatalf("distinct queries must not share cache entries: reads=%d queries=%d", reads, len(queries))
	}
	if _, err := service.PublicCatalog(ctx, 1, 50, fxPath1); err != nil {
		t.Fatal(err)
	}
	if got := counts.listCalls + counts.scopedListCalls; got != reads {
		t.Fatalf("repeated query missed cache: reads=%d want=%d", got, reads)
	}
}

func TestPublicCatalogCacheFallbackOnCacheErrors(t *testing.T) {
	ctx := context.Background()
	cases := []struct {
		name  string
		setup func(*fakePublicCatalogCache)
	}{
		{"read error", func(c *fakePublicCatalogCache) { c.getErr = errors.New("redis read down") }},
		{"write error", func(c *fakePublicCatalogCache) { c.setErr = errors.New("redis write down") }},
		{"read and write error", func(c *fakePublicCatalogCache) {
			c.getErr = errors.New("redis read down")
			c.setErr = errors.New("redis write down")
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			service, counts, fake := cachedFixtureService(t)
			tc.setup(fake)
			got, err := service.PublicCatalog(ctx, 1, 50, fxPath1)
			if err != nil {
				t.Fatalf("Redis failure must not fail the catalog: %v", err)
			}
			if counts.listCalls != 1 || counts.productBatchCalls != 1 {
				t.Fatalf("expected database fallback on cache failure: %+v", counts)
			}
			plainService, _, _ := newFixtureService(t, true)
			want, wantErr := plainService.PublicCatalog(ctx, 1, 50, fxPath1)
			if wantErr != nil {
				t.Fatal(wantErr)
			}
			if !reflect.DeepEqual(got, want) {
				t.Fatalf("fallback page differs: got=%+v want=%+v", got, want)
			}
		})
	}
}

func TestPublicCatalogCacheDisabledByDefault(t *testing.T) {
	service, _, counts := newFixtureService(t, true)
	if service.publicCatalogCache != nil {
		t.Fatal("cache must be opt-in")
	}
	if _, err := service.PublicCatalog(context.Background(), 1, 50, fxPath1); err != nil {
		t.Fatal(err)
	}
	if _, err := service.PublicCatalog(context.Background(), 1, 50, fxPath1); err != nil {
		t.Fatal(err)
	}
	if counts.listCalls != 2 {
		t.Fatalf("cache-less service must read the repository each time, got %d", counts.listCalls)
	}
	if got := service.WithPublicCatalogCache(nil); got.publicCatalogCache != nil {
		t.Fatal("WithPublicCatalogCache(nil) must disable caching")
	}
}

func TestPublicCatalogCacheUnreachableRedisFallback(t *testing.T) {
	opts, err := redis.ParseURL("redis://127.0.0.1:65530/0")
	if err != nil {
		t.Fatal(err)
	}
	opts.DialTimeout = 50 * time.Millisecond
	opts.ReadTimeout = 50 * time.Millisecond
	opts.WriteTimeout = 50 * time.Millisecond
	opts.MaxRetries = 0
	client := redis.NewClient(opts)
	defer client.Close()

	service, _, counts := newFixtureService(t, true)
	// Optional variadic constructor injection must accept a cache.Store too.
	service = NewService(service.repo, service.catalog, service.taxonomy, service.schools, cache.NewStore(client))
	if service.publicCatalogCache == nil {
		t.Fatal("expected cache to be enabled from the optional store")
	}
	started := time.Now()
	got, err := service.PublicCatalog(context.Background(), 1, 50, fxPath1)
	if err != nil {
		t.Fatalf("unreachable Redis must fall back to Postgres: %v", err)
	}
	if time.Since(started) > 5*time.Second {
		t.Fatalf("unreachable Redis blocked the catalog for %v", time.Since(started))
	}
	if counts.listCalls != 1 || counts.productBatchCalls != 1 {
		t.Fatalf("expected database fallback, got %+v", counts)
	}
	plainService, _, _ := newFixtureService(t, true)
	want, wantErr := plainService.PublicCatalog(context.Background(), 1, 50, fxPath1)
	if wantErr != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("fallback page differs: %v got=%+v want=%+v", wantErr, got, want)
	}
}

func TestPublicCatalogCacheInvalidatedByProductMutations(t *testing.T) {
	ctx := context.Background()
	rev0 := 0
	createWrite := commerce.ProductWrite{
		Code: "NEW-CACHE-1", ProductType: commerce.ProductPackage, Name: "new package", Status: commerce.ProductActive,
		AccessMode: commerce.AccessPaid, PriceMinor: 1500, Currency: "SAR", IsVisible: true,
		Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeAll}}},
	}
	updateWrite := commerce.ProductWrite{
		Code: "UPD-CACHE-1", ProductType: commerce.ProductPackage, Name: "updated package", Status: commerce.ProductActive,
		AccessMode: commerce.AccessPaid, PriceMinor: 1600, Currency: "SAR", IsVisible: true,
		Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeAll}}},
	}
	cases := []struct {
		name   string
		mutate func(*Service) error
		saw    func(*fixtureCallCounts) int
	}{
		{"product create", func(s *Service) error {
			_, err := s.CreateProduct(ctx, adminActor(), createWrite)
			return err
		}, func(c *fixtureCallCounts) int { return c.createCalls }},
		{"product update", func(s *Service) error {
			_, err := s.UpdateProduct(ctx, adminActor(), "10000000-0000-4000-8000-000000000001", 1, updateWrite)
			return err
		}, func(c *fixtureCallCounts) int { return c.updateCalls }},
		{"course offer upsert", func(s *Service) error {
			_, err := s.UpsertCourseOffer(ctx, adminActor(), fxCourse1, commerce.CourseOfferWrite{
				AccessMode: commerce.AccessPaid, PriceMinor: 5000, Currency: "SAR", Status: commerce.ProductActive, IsVisible: true, ExpectedOfferRevision: &rev0,
			})
			return err
		}, func(c *fixtureCallCounts) int { return c.offerCalls }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			service, counts, fake := cachedFixtureService(t)
			if _, err := service.PublicCatalog(ctx, 1, 50, fxPath1); err != nil {
				t.Fatal(err)
			}
			if counts.listCalls != 1 {
				t.Fatalf("warm-up read count = %d", counts.listCalls)
			}
			if _, err := service.PublicCatalog(ctx, 1, 50, fxPath1); err != nil {
				t.Fatal(err)
			}
			if counts.listCalls != 1 {
				t.Fatalf("warm-up was not cached: reads=%d", counts.listCalls)
			}
			if err := tc.mutate(service); err != nil {
				t.Fatalf("mutation failed: %v", err)
			}
			if tc.saw(counts) != 1 {
				t.Fatalf("mutation did not reach the repository: %+v", counts)
			}
			if fake.incrs != 1 {
				t.Fatalf("expected one cache generation bump, got %d", fake.incrs)
			}
			if _, err := service.PublicCatalog(ctx, 1, 50, fxPath1); err != nil {
				t.Fatal(err)
			}
			if counts.listCalls != 2 {
				t.Fatalf("mutation did not invalidate the catalog cache: reads=%d", counts.listCalls)
			}
			if _, err := service.PublicCatalog(ctx, 1, 50, fxPath1); err != nil {
				t.Fatal(err)
			}
			if counts.listCalls != 2 {
				t.Fatalf("re-read after invalidation was not cached: reads=%d", counts.listCalls)
			}
		})
	}
}

func TestPublicCatalogCacheNotInvalidatedByRejectedMutation(t *testing.T) {
	ctx := context.Background()
	service, counts, fake := cachedFixtureService(t)
	if _, err := service.PublicCatalog(ctx, 1, 50, fxPath1); err != nil {
		t.Fatal(err)
	}
	// Free product with a non-zero price is rejected before persistence.
	_, err := service.CreateProduct(ctx, adminActor(), commerce.ProductWrite{
		Code: "BAD-CACHE-1", ProductType: commerce.ProductPackage, Name: "bad package", Status: commerce.ProductActive,
		AccessMode: commerce.AccessFree, PriceMinor: 500, Currency: "SAR", IsVisible: true,
		Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeAll}}},
	})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected invalid input, got %v", err)
	}
	// A forbidden write must not invalidate either.
	_, err = service.UpdateProduct(ctx, studentActor(), "10000000-0000-4000-8000-000000000001", 1, commerce.ProductWrite{})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
	if fake.incrs != 0 {
		t.Fatalf("rejected mutations must not bump the cache generation: %d", fake.incrs)
	}
	if _, err := service.PublicCatalog(ctx, 1, 50, fxPath1); err != nil {
		t.Fatal(err)
	}
	if counts.listCalls != 1 {
		t.Fatalf("rejected mutations must keep the cache hit: reads=%d", counts.listCalls)
	}
}

func TestPublicCatalogCacheInvalidationSurvivesIncrError(t *testing.T) {
	ctx := context.Background()
	service, counts, fake := cachedFixtureService(t)
	if _, err := service.PublicCatalog(ctx, 1, 50, fxPath1); err != nil {
		t.Fatal(err)
	}
	fake.incrErr = errors.New("redis unavailable")
	if _, err := service.CreateProduct(ctx, adminActor(), commerce.ProductWrite{
		Code: "NEW-CACHE-2", ProductType: commerce.ProductPackage, Name: "new package", Status: commerce.ProductActive,
		AccessMode: commerce.AccessPaid, PriceMinor: 1500, Currency: "SAR", IsVisible: true,
		Package: &commerce.PackageWrite{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeAll}}},
	}); err != nil {
		t.Fatalf("write must succeed while Redis is down: %v", err)
	}
	if counts.createCalls != 1 {
		t.Fatalf("mutation did not persist: %+v", counts)
	}
}

// cacheProviderTaxonomy mirrors the taxonomy repository: it is a normal
// TaxonomyResolver that also lends its cache store to the commerce catalog.
type cacheProviderTaxonomy struct {
	fixtureTaxonomy
	store *cache.Store
}

func (t cacheProviderTaxonomy) PublicCatalogCacheStore() *cache.Store { return t.store }

func TestNewServiceAutoWiresCacheStoreFromTaxonomyProvider(t *testing.T) {
	opts, err := redis.ParseURL("redis://127.0.0.1:65530/0")
	if err != nil {
		t.Fatal(err)
	}
	opts.DialTimeout = 50 * time.Millisecond
	opts.ReadTimeout = 50 * time.Millisecond
	opts.WriteTimeout = 50 * time.Millisecond
	opts.MaxRetries = 0
	client := redis.NewClient(opts)
	defer client.Close()
	store := cache.NewStore(client)

	f := newPublicCatalogFixture()
	counts := &fixtureCallCounts{}
	repo := &fixtureBatchRepo{fixtureRepo: &fixtureRepo{f: f, counts: counts}}
	taxonomy := cacheProviderTaxonomy{fixtureTaxonomy: fixtureTaxonomy{f: f, counts: counts}, store: store}
	service := NewService(repo, fixtureCatalogWithCounter(f, counts), taxonomy, nil)
	if service.publicCatalogCache == nil {
		t.Fatal("taxonomy cache provider was not detected by NewService")
	}
	adapted, ok := service.publicCatalogCache.(redisPublicCatalogCache)
	if !ok || adapted.store != store {
		t.Fatalf("NewService did not use the taxonomy store: %#v", service.publicCatalogCache)
	}

	// A provider that has no cache store (taxonomy without Redis wiring) stays off.
	withoutStore := NewService(repo, fixtureCatalogWithCounter(f, counts), cacheProviderTaxonomy{fixtureTaxonomy: fixtureTaxonomy{f: f, counts: counts}}, nil)
	if withoutStore.publicCatalogCache != nil {
		t.Fatal("nil taxonomy cache store must leave caching disabled")
	}
	// Stub taxonomies that do not implement the provider keep caching off too.
	stubOnly := NewService(repo, fixtureCatalogWithCounter(f, counts), fixtureTaxonomy{f: f, counts: counts}, nil)
	if stubOnly.publicCatalogCache != nil {
		t.Fatal("stub taxonomy must not enable caching")
	}
	// An explicit optional store wins over the provider (and nil disables).
	explicit := NewService(repo, fixtureCatalogWithCounter(f, counts), taxonomy, nil, store)
	if explicit.publicCatalogCache == nil {
		t.Fatal("explicit optional cache store was not applied")
	}
	disabled := NewService(repo, fixtureCatalogWithCounter(f, counts), taxonomy, nil, nil)
	if disabled.publicCatalogCache != nil {
		t.Fatal("explicit nil optional store must disable caching")
	}
}
func randomCatalogTestUUID(t *testing.T) string {
	t.Helper()
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		t.Fatal(err)
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func liveCatalogTestRedis(t *testing.T) *redis.Client {
	t.Helper()
	url := os.Getenv("REDIS_URL")
	if url == "" {
		url = "redis://localhost:6379/0"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	client, err := cache.Open(ctx, url)
	if err != nil {
		t.Skipf("skipping live Redis PublicCatalog cache test: %v", err)
	}
	return client
}

func TestPublicCatalogRedisCacheRoundTrip(t *testing.T) {
	ctx := context.Background()
	client := liveCatalogTestRedis(t)
	defer client.Close()
	store := cache.NewStore(client)

	f := newPublicCatalogFixture()
	uniquePath := randomCatalogTestUUID(t)
	uniqueProduct := randomCatalogTestUUID(t)
	f.validPaths[uniquePath] = true
	f.visiblePaths[uniquePath] = true
	p := fixturePackage(uniqueProduct, 42, commerce.PackageItem{ScopeType: commerce.ScopePath, PathID: uniquePath})
	f.products[p.ID] = p
	f.order = append(f.order, p.ID)
	counts := &fixtureCallCounts{}
	repo := &fixtureRepo{f: f, counts: counts}
	service := NewService(&fixtureBatchRepo{fixtureRepo: repo}, fixtureCatalogWithCounter(f, counts), fixtureTaxonomy{f: f, counts: counts}, nil, store)
	if service.publicCatalogCache == nil {
		t.Fatal("optional NewService cache.Store did not enable caching")
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		keys, _ := client.Keys(cleanup, publicCatalogCacheKeyPrefix+"*:path="+uniquePath+":*").Result()
		if len(keys) > 0 {
			_ = client.Del(cleanup, keys...).Err()
		}
	}()

	first, err := service.PublicCatalog(ctx, 1, 50, uniquePath)
	if err != nil {
		t.Fatal(err)
	}
	if len(first.Items) != 1 || first.Items[0].ID != uniqueProduct {
		t.Fatalf("unexpected live cached page: %+v", first)
	}
	if counts.listCalls != 1 {
		t.Fatalf("first live read must reach the repository, got %d", counts.listCalls)
	}
	second, err := service.PublicCatalog(ctx, 1, 50, uniquePath)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(first, second) || counts.listCalls != 1 {
		t.Fatalf("expected a Redis hit: reads=%d first=%+v second=%+v", counts.listCalls, first, second)
	}
	InvalidatePublicCatalogCache(ctx, store)
	if _, err := service.PublicCatalog(ctx, 1, 50, uniquePath); err != nil {
		t.Fatal(err)
	}
	if counts.listCalls != 2 {
		t.Fatalf("shared invalidation hook did not bypass the cached page: reads=%d", counts.listCalls)
	}
}
