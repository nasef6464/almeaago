type PendingKey = { fingerprint: string; key: string };
const LIMIT = 32;
type StorageAccess = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
function canonicalFingerprint(value: string): string {
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed) || parsed.length !== 2 || typeof parsed[0] !== 'string' ||
      !parsed[1] || typeof parsed[1] !== 'object' || !Array.isArray(parsed[1].skillIds)) throw new Error('Invalid saved quiz request');
  return JSON.stringify([parsed[0], { ...parsed[1], skillIds: [...parsed[1].skillIds].sort() }]);
}
function pendingKeys(storage: StorageAccess, actor: string): PendingKey[] {
  const stored = storage.getItem(`self-quiz-start:${actor}`);
  if (!stored) return [];
  const parsed: unknown = JSON.parse(stored);
  const items = Array.isArray(parsed) ? parsed : [parsed];
  if (items.length > LIMIT || !items.every(item => item && typeof item.key === 'string' &&
    typeof item.fingerprint === 'string')) throw new Error('Invalid saved quiz keys');
  return items.map(item => {
    const fingerprint = canonicalFingerprint(item.fingerprint);
    if (JSON.parse(fingerprint)[0] !== actor) throw new Error('Mismatched saved quiz actor');
    return { fingerprint, key: item.key };
  });
}
export function reserveSelfQuizKey(storage: StorageAccess, actor: string, request: string, newKey: () => string): string {
  const fingerprint = canonicalFingerprint(request);
  if (JSON.parse(fingerprint)[0] !== actor) throw new Error('Mismatched quiz actor');
  const items = pendingKeys(storage, actor);
  const match = items.find(item => item.fingerprint === fingerprint);
  if (match) return match.key;
  if (items.length >= LIMIT) throw new Error('Too many unresolved quiz starts');
  const key = newKey();
  storage.setItem(`self-quiz-start:${actor}`, JSON.stringify([...items, { fingerprint, key }]));
  return key;
}
export function retireSelfQuizKey(storage: StorageAccess, actor: string, request: string, key: string): void {
  const fingerprint = canonicalFingerprint(request);
  const items = pendingKeys(storage, actor);
  const remaining = items.filter(item => item.fingerprint !== fingerprint || item.key !== key);
  if (remaining.length === items.length) return;
  if (remaining.length) storage.setItem(`self-quiz-start:${actor}`, JSON.stringify(remaining));
  else storage.removeItem(`self-quiz-start:${actor}`);
}
