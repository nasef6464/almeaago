/** Complete a bounded administrator inventory; never report a truncated list as empty. */
export async function readScopedPages<T extends { id: string }>(
  load: (page: number) => Promise<{ items?: T[]; hasMore?: boolean }>,
  signal: AbortSignal,
): Promise<T[]> {
  const rows = new Map<string, T>();
  for (let page = 1; page <= 50; page++) {
    signal.throwIfAborted();
    const result = await load(page);
    signal.throwIfAborted();
    if (!Array.isArray(result.items) || typeof result.hasMore !== 'boolean') throw new Error('تعذر التحقق من صفحات المحتوى.');
    for (const item of result.items) rows.set(item.id, item);
    if (!result.hasMore) return [...rows.values()];
    if (!result.items.length) throw new Error('تعذر استكمال صفحات المحتوى.');
  }
  throw new Error('القائمة أكبر من حد الحصر. افتح مركز المحتوى المخصص للعرض بالصفحات.');
}
