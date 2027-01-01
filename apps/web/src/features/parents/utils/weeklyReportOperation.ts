// Stable identity for one manual weekly-report send intent. The id is
// created once, kept across retries and page reloads, and cleared only
// after the server confirms completion — so a lost response or a partial
// multi-part failure resumes the same operation instead of duplicating
// parts that already reached the parent's inbox.

export interface OperationStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function storageKey(ownerId: string): string {
  return `almeaa.parentWeeklyReportOperation.v1:${ownerId}`;
}

export function weeklyReportOperationId(
  storage: OperationStorage,
  ownerId: string,
  createId: () => string = () => crypto.randomUUID(),
): string {
  const key = storageKey(ownerId);
  const existing = storage.getItem(key);
  if (existing && UUID_PATTERN.test(existing)) return existing;
  const created = createId();
  storage.setItem(key, created);
  return created;
}

export function clearWeeklyReportOperation(storage: OperationStorage, ownerId: string): void {
  storage.removeItem(storageKey(ownerId));
}
