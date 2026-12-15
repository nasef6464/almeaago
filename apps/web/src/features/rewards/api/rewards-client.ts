export type RewardLevelCode =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'elite';

export type RewardEntryType =
  | 'grant'
  | 'reserve'
  | 'release'
  | 'spend'
  | 'expire'
  | 'reversal'
  | 'adjustment';

// Narrow student payload: the server sends only balances and level for the
// account, and only display fields per ledger entry. Internal bookkeeping
// (idempotency keys, metadata, campaign/rule linkage) never reaches here.
export interface RewardAccount {
  xpBalance: number;
  apAvailable: number;
  apPending: number;
  apReserved: number;
  apSpent: number;
  apExpired: number;
  apReversed: number;
  levelCode: RewardLevelCode;
}

export interface RewardLedgerEntry {
  id: string;
  currency: 'xp' | 'ap';
  entryType: RewardEntryType;
  signedDelta: number;
  sourceEventType: string;
  reason?: string;
  createdAt: string;
}

export interface RewardAccountSummary {
  account: RewardAccount;
  entries: RewardLedgerEntry[];
}

export interface RewardAchievementItem {
  id: string;
  code: string;
  title: string;
  description: string;
  badgeIcon: string;
  minXp: number;
  unlocked: boolean;
  unlockedAt?: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    let message = `تعذر إتمام طلب المكافآت (${response.status})`;
    try {
      const payload = (await response.json()) as {
        message?: unknown;
        error?: { message?: unknown } | null;
      };
      const candidate = payload.error?.message ?? payload.message;
      if (typeof candidate === 'string' && candidate.trim()) {
        message = candidate;
      }
    } catch {
      // Preserve fallback message for non-JSON errors.
    }
    throw Object.assign(new Error(message), { status: response.status });
  }
  return response.json() as Promise<T>;
}

export const rewardsClient = {
  mySummary(limit = 15, signal?: AbortSignal) {
    return request<RewardAccountSummary>(
      `/api/v1/rewards/me?limit=${encodeURIComponent(String(limit))}`,
      { signal },
    );
  },
  myAchievements(signal?: AbortSignal) {
    return request<{ achievements: RewardAchievementItem[] }>(
      '/api/v1/rewards/achievements',
      { signal },
    );
  },
};
