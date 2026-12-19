export const MAX_CATALOG_PAGES = 20;

export interface CatalogPageResponse<T> {
  items: T[];
  hasMore: boolean;
}

export async function fetchBoundedCatalog<T>(
  fetchPage: (page: number, signal?: AbortSignal) => Promise<CatalogPageResponse<T>>,
  signal?: AbortSignal,
  maxPages: number = MAX_CATALOG_PAGES,
): Promise<T[]> {
  const products: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    if (signal?.aborted) break;
    const response = await fetchPage(page, signal);
    products.push(...response.items);
    if (!response.hasMore) break;
  }
  return products;
}
