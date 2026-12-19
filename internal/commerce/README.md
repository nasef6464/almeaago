# commerce

Products, packages, pricing, payments and entitlements.

Business logic belongs in this domain. Cross-domain access must use explicit contracts, not arbitrary table access.

## Public catalog reads and cache

`PublicCatalog` loads the page rows, the full products and the unique scope targets of
that page in batches (`PublicCatalogBatchRepository`, implemented by the Postgres
repository). The batched scope queries mirror the content/taxonomy reference rules;
`public_catalog_batch_integration_test.go` compares them with the owning resolvers.
Repositories that do not implement the batch contract keep the original per-item path.

The optional Redis page cache uses a 90s TTL and a shared generation key
(`PublicCatalogCacheGenerationKey`). `NewService` enables it when the taxonomy resolver
implements `PublicCatalogCacheProvider` (the taxonomy repository exposes `r.cache`);
otherwise or when its store is nil, caching stays off. An explicit `*cache.Store` can
also be passed to `NewService` or `WithPublicCatalogCache`. Commerce product
create/update and course-offer upsert bump the generation; taxonomy mutations bump it in
`invalidateBootstrapCache`, and content course mutations call the same exported
`InvalidatePublicCatalogCache(ctx, store)` after commit. Redis errors never fail a
catalog read: they fall back to Postgres.
