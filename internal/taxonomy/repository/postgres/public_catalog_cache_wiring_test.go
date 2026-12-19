package postgres

import (
	"context"
	"reflect"
	"testing"

	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

// The unfiltered public catalog page key (generation is the wildcard segment).
const publicCatalogWiringPagePattern = "almeaa:cache:commerce:public-catalog:v1:page:*:page=1:limit=50:path=:subject=:content="

// publicCatalogWiringRepo is the minimal Commerce repository needed to prove the
// public catalog cache is enabled through the taxonomy cache provider.
type publicCatalogWiringRepo struct {
	commerceapp.Repository // unused methods fail loudly instead of silently succeeding
	reads                  int
}

func (r *publicCatalogWiringRepo) ListPublicCatalog(_ context.Context, page, limit int, _ string) (commerce.PublicCatalogPage, error) {
	r.reads++
	return commerce.PublicCatalogPage{Page: page, Limit: limit, Items: []commerce.PublicProduct{{ID: "wiring-product"}}}, nil
}

func (r *publicCatalogWiringRepo) GetProduct(context.Context, string) (commerce.Product, error) {
	return commerce.Product{
		ID: "wiring-product", Code: "WIRING", ProductType: commerce.ProductPackage, Name: "Catalog product",
		Status: commerce.ProductActive, AccessMode: commerce.AccessPaid, PriceMinor: 1000, Currency: "SAR", IsVisible: true,
		Package: &commerce.Package{PackageKind: commerce.PackageBundle, Items: []commerce.PackageItem{{ScopeType: commerce.ScopeAll}}},
	}, nil
}

// TestCommercePublicCatalogUsesTaxonomyCacheStoreAndInvalidation proves the
// production wiring path: the taxonomy repository exposes its cache.Store, the
// unchanged commerce NewService call picks it up, a second read is a cache hit,
// and the taxonomy mutation invalidation hook (invalidateBootstrapCache, used by
// every path/subject/level/skill write and delete) bumps the commerce generation.
func TestCommercePublicCatalogUsesTaxonomyCacheStoreAndInvalidation(t *testing.T) {
	client := getTestRedis(t)
	defer client.Close()
	ctx := context.Background()

	clearPages := func() {
		t.Helper()
		keys, err := client.Keys(ctx, publicCatalogWiringPagePattern).Result()
		if err != nil {
			t.Fatalf("scan public catalog page keys: %v", err)
		}
		if len(keys) > 0 {
			if err := client.Del(ctx, keys...).Err(); err != nil {
				t.Fatalf("clear public catalog page keys: %v", err)
			}
		}
	}
	clearPages()
	defer clearPages()

	taxonomyRepo := New(nil, client)
	store := taxonomyRepo.PublicCatalogCacheStore()
	if store == nil || store != taxonomyRepo.cache {
		t.Fatalf("taxonomy must expose its cache store: store=%v cache=%v", store, taxonomyRepo.cache)
	}
	// Start from a fresh generation so a page cached by an earlier local run cannot hit.
	commerceapp.InvalidatePublicCatalogCache(ctx, store)

	repo := &publicCatalogWiringRepo{}
	// This is exactly how cmd/api composes the service: no extra cache argument.
	service := commerceapp.NewService(repo, nil, taxonomyRepo, nil)

	first, err := service.PublicCatalog(ctx, 1, 50)
	if err != nil {
		t.Fatalf("first PublicCatalog: %v", err)
	}
	if repo.reads != 1 {
		t.Fatalf("first catalog read must reach the repository, got %d", repo.reads)
	}
	second, err := service.PublicCatalog(ctx, 1, 50)
	if err != nil {
		t.Fatalf("second PublicCatalog: %v", err)
	}
	if !reflect.DeepEqual(first, second) {
		t.Fatalf("cached page differs: first=%+v second=%+v", first, second)
	}
	if repo.reads != 1 {
		t.Fatalf("taxonomy cache store was not used by the commerce service: reads=%d", repo.reads)
	}

	// All taxonomy path/subject/level/skill mutations and deletes funnel through
	// invalidateBootstrapCache: it must also invalidate the commerce catalog.
	taxonomyRepo.invalidateBootstrapCache(ctx)
	third, err := service.PublicCatalog(ctx, 1, 50)
	if err != nil {
		t.Fatalf("third PublicCatalog: %v", err)
	}
	if repo.reads != 2 {
		t.Fatalf("taxonomy invalidation did not bump the commerce generation: reads=%d", repo.reads)
	}
	if !reflect.DeepEqual(first, third) {
		t.Fatalf("re-read after invalidation differs: first=%+v third=%+v", first, third)
	}
	if _, err := service.PublicCatalog(ctx, 1, 50); err != nil {
		t.Fatalf("fourth PublicCatalog: %v", err)
	}
	if repo.reads != 2 {
		t.Fatalf("post-invalidation page was not cached again: reads=%d", repo.reads)
	}
}

func TestTaxonomyCacheStoreProviderNilWithoutRedis(t *testing.T) {
	repo := New(nil)
	if repo.PublicCatalogCacheStore() != nil {
		t.Fatal("taxonomy repository without Redis must not expose a cache store")
	}
	var nilRepo *Repository
	if nilRepo.PublicCatalogCacheStore() != nil {
		t.Fatal("nil taxonomy repository must not expose a cache store")
	}
}
