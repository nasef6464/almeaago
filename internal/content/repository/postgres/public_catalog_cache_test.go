package postgres

import (
	"context"
	"errors"
	"testing"

	"github.com/redis/go-redis/v9"

	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
)

// TestCourseMutationCacheStoreBumpsPublicCatalogGeneration proves the content
// repository shares its Redis cache store with the commerce public catalog
// generation. The four course eligibility mutations (CreateCourse, UpdateCourse,
// SetCourseWorkflow, SetCoursePublication) call invalidatePublicCatalogCache after
// a successful commit.
func TestCourseMutationCacheStoreBumpsPublicCatalogGeneration(t *testing.T) {
	client := getTestRedis(t)
	defer client.Close()
	ctx := context.Background()

	readGeneration := func() int64 {
		t.Helper()
		generation, err := client.Get(ctx, commerceapp.PublicCatalogCacheGenerationKey).Int64()
		if errors.Is(err, redis.Nil) {
			return 0
		}
		if err != nil {
			t.Fatalf("read commerce public catalog generation: %v", err)
		}
		return generation
	}

	repo := New(nil, nil, client)
	if repo.cache == nil {
		t.Fatal("content repository cache store was not configured from the Redis client")
	}
	before := readGeneration()
	repo.invalidatePublicCatalogCache(ctx)
	if after := readGeneration(); after != before+1 {
		t.Fatalf("course mutation invalidation did not bump the commerce generation: before=%d after=%d", before, after)
	}

	// Unwired repositories stay safe no-ops.
	New(nil, nil).invalidatePublicCatalogCache(ctx)
	var nilRepo *Repository
	nilRepo.invalidatePublicCatalogCache(ctx)
}
