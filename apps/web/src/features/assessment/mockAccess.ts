import { useCallback, useEffect, useMemo, useState } from 'react';
import { attemptClient, AttemptHttpError } from './api/attempt-client';
import type { MockAccessState } from './mockAccessCopy';

export { deniedCopy, mockPackagesURL } from './mockAccessCopy';
export type { MockAccessState, MockDeniedCopy } from './mockAccessCopy';

function previewStateFromError(error: unknown): MockAccessState {
  const status = error instanceof AttemptHttpError ? error.status : undefined;
  if (status === 404) return { status: 'locked', reason: 'unavailable' };
  return { status: 'error', httpStatus: status };
}

/**
 * Advisory eligibility for visible mock cards. Start remains authoritative.
 * Only authenticated students are queried; the response is per-account and never cached globally.
 */
export function useMockAccessPreviews(ownerId: string | undefined, ids: string[], enabled: boolean) {
  const key = useMemo(() => [...new Set(ids.filter(Boolean))].sort().join('|'), [ids]);
  const [states, setStates] = useState<Record<string, MockAccessState>>({});
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    if (!enabled || !ownerId || !key) {
      setStates({});
      return;
    }
    const list = key.split('|');
    const controller = new AbortController();
    let active = true;
    let cursor = 0;
    setStates(Object.fromEntries(list.map((id) => [id, { status: 'checking' } as const])));
    const worker = async () => {
      while (active && cursor < list.length) {
        const id = list[cursor++];
        try {
          const result = await attemptClient.previewAccess(id, controller.signal);
          if (!active) continue;
          if (typeof result?.allowed !== 'boolean') {
            setStates((prev) => ({ ...prev, [id]: { status: 'error' } }));
            continue;
          }
          setStates((prev) => ({
            ...prev,
            [id]: result.allowed
              ? { status: 'allowed', reason: result.reason || '' }
              : { status: 'locked', reason: result.reason || 'unavailable' },
          }));
        } catch (error) {
          if (active && !controller.signal.aborted) {
            setStates((prev) => ({ ...prev, [id]: previewStateFromError(error) }));
          }
        }
      }
    };
    void Promise.all(Array.from({ length: Math.min(4, list.length) }, () => worker()));
    return () => {
      active = false;
      controller.abort();
    };
  }, [enabled, key, nonce, ownerId]);

  return { states, reload };
}
