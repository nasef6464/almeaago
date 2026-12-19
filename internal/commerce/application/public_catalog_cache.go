package application

import (
	"context"
	"errors"
	"fmt"
	"time"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	"github.com/nasef6464/almeaago/internal/platform/cache"
)

const (
	// PublicCatalogCacheGenerationKey is the Redis counter bumped after every
	// mutation that can change the public catalog. Cached pages embed the
	// generation in their key, so one bump invalidates every page/filter variant.
	PublicCatalogCacheGenerationKey = "almeaa:cache:commerce:public-catalog:v1:generation"
	publicCatalogCacheKeyPrefix     = "almeaa:cache:commerce:public-catalog:v1:page"
	publicCatalogCacheTTL           = 90 * time.Second
	publicCatalogCacheEvictTimeout  = 2 * time.Second
)

// PublicCatalogCacheProvider is implemented by owners that can lend their
// Redis cache store to the commerce catalog (the taxonomy repository does this).
// NewService detects it on the taxonomy argument so production gets the cache
// without changing the cmd/api wiring; nil or stub taxonomy keeps caching off.
type PublicCatalogCacheProvider interface {
	PublicCatalogCacheStore() *cache.Store
}

// PublicCatalogCacheStore is the minimal cache contract PublicCatalog needs.
// *cache.Store is adapted by WithPublicCatalogCache; tests can inject an
// in-memory fake through WithPublicCatalogCacheStore.
type PublicCatalogCacheStore interface {
	GetJSON(ctx context.Context, key string, dst any) (bool, error)
	SetJSON(ctx context.Context, key string, val any, ttl time.Duration) error
	Incr(ctx context.Context, key string) (int64, error)
}

// redisPublicCatalogCache adapts the project cache.Store to the small contract
// public catalog caching needs. It adds no Redis behavior beyond Store.Client().Incr
// for the shared generation counter.
type redisPublicCatalogCache struct{ store *cache.Store }

func (c redisPublicCatalogCache) GetJSON(ctx context.Context, key string, dst any) (bool, error) {
	return c.store.GetJSON(ctx, key, dst)
}

func (c redisPublicCatalogCache) SetJSON(ctx context.Context, key string, val any, ttl time.Duration) error {
	return c.store.SetJSON(ctx, key, val, ttl)
}

func (c redisPublicCatalogCache) Incr(ctx context.Context, key string) (int64, error) {
	client := c.store.Client()
	if client == nil {
		return 0, errors.New("commerce public catalog cache is not configured")
	}
	return client.Incr(ctx, key).Result()
}

func newRedisPublicCatalogCache(store *cache.Store) PublicCatalogCacheStore {
	if store == nil || store.Client() == nil {
		return nil
	}
	return redisPublicCatalogCache{store: store}
}

// WithPublicCatalogCache enables the optional short-lived Redis cache for
// PublicCatalog. Passing a nil store disables it. Like content/taxonomy caching,
// Redis failures are non-fatal: a miss or error falls back to Postgres.
func (s *Service) WithPublicCatalogCache(store *cache.Store) *Service {
	if s == nil {
		return nil
	}
	s.publicCatalogCache = newRedisPublicCatalogCache(store)
	return s
}

// WithPublicCatalogCacheStore injects a custom cache implementation. Production
// wiring uses WithPublicCatalogCache with cache.NewStore(redisClient).
func (s *Service) WithPublicCatalogCacheStore(store PublicCatalogCacheStore) *Service {
	if s == nil {
		return nil
	}
	s.publicCatalogCache = store
	return s
}

func publicCatalogPageCacheKey(generation int64, page, limit int, pathID, subjectID string, contentType commerce.ContentType) string {
	return fmt.Sprintf("%s:%d:page=%d:limit=%d:path=%s:subject=%s:content=%s", publicCatalogCacheKeyPrefix, generation, page, limit, pathID, subjectID, contentType)
}

// publicCatalogCacheKey resolves the current generation and returns the page key.
// An empty key means caching is disabled or Redis is unreachable, and the caller
// must use the normal database path.
func (s *Service) publicCatalogCacheKey(ctx context.Context, page, limit int, pathID, subjectID string, contentType commerce.ContentType) string {
	if s.publicCatalogCache == nil {
		return ""
	}
	var generation int64
	hit, err := s.publicCatalogCache.GetJSON(ctx, PublicCatalogCacheGenerationKey, &generation)
	if err != nil {
		return ""
	}
	if !hit {
		generation = 0
	}
	return publicCatalogPageCacheKey(generation, page, limit, pathID, subjectID, contentType)
}

func (s *Service) readPublicCatalogCache(ctx context.Context, key string) (commerce.PublicCatalogPage, bool) {
	if key == "" || s.publicCatalogCache == nil {
		return commerce.PublicCatalogPage{}, false
	}
	var cached commerce.PublicCatalogPage
	hit, err := s.publicCatalogCache.GetJSON(ctx, key, &cached)
	if err != nil || !hit {
		return commerce.PublicCatalogPage{}, false
	}
	return cached, true
}

func (s *Service) cachePublicCatalogPage(ctx context.Context, key string, page commerce.PublicCatalogPage) {
	if key == "" || s.publicCatalogCache == nil {
		return
	}
	_ = s.publicCatalogCache.SetJSON(ctx, key, page, publicCatalogCacheTTL)
}

// invalidatePublicCatalogCache bumps the shared generation after a product write.
// Redis errors are ignored: the cache is not durable authority.
func (s *Service) invalidatePublicCatalogCache(ctx context.Context) {
	if s == nil || s.publicCatalogCache == nil {
		return
	}
	bumpPublicCatalogCacheGeneration(ctx, s.publicCatalogCache)
}

func bumpPublicCatalogCacheGeneration(ctx context.Context, store PublicCatalogCacheStore) {
	if store == nil {
		return
	}
	// Like cache.Store.Delete, eviction is bounded and independent of a caller
	// context that may already be cancelled after a successful mutation.
	evictCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), publicCatalogCacheEvictTimeout)
	defer cancel()
	_, _ = store.Incr(evictCtx, PublicCatalogCacheGenerationKey)
}

// InvalidatePublicCatalogCache is the invalidation hook for owners of related
// catalog inputs (taxonomy path/subject and course publication/scope mutations).
// Commerce product writes already invalidate through the Service. It is a no-op
// for a nil store and ignores Redis failures.
func InvalidatePublicCatalogCache(ctx context.Context, store *cache.Store) {
	if store == nil {
		return
	}
	bumpPublicCatalogCacheGeneration(ctx, redisPublicCatalogCache{store: store})
}
