import {validateRedemptionReview} from './redemption-review-validation';
import { apiFetch, csrfHeaders } from '../../../shared/api/http';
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

export interface RewardAccount {
  id: string;
  subjectType: 'user' | 'school';
  userId?: string;
  schoolId?: string;
  xpBalance: number;
  apAvailable: number;
  apPending: number;
  apReserved: number;
  apSpent: number;
  apExpired: number;
  apReversed: number;
  levelCode: RewardLevelCode;
  createdAt: string;
  updatedAt: string;
}

export interface RewardLedgerEntry {
  id: string;
  accountId: string;
  currency: 'xp' | 'ap';
  entryType: RewardEntryType;
  amount: number;
  signedDelta: number;
  fundingSource: 'platform' | 'school' | 'promo' | 'education';
  sourceEventType: string;
  sourceEventId: string;
  reason?: string;
  createdAt: string;
}

export interface RewardAccountSummary {
  canReviewBudgets?: boolean;
  account: RewardAccount;
  entries: RewardLedgerEntry[];
}

export interface RewardAchievementItem {
  id: string;
  code: string;
  title: string;
  description: string;
  badgeIcon: string;
  ruleCode?: string;
  minXp: number;
  unlocked: boolean;
  unlockedAt?: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, {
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
  if (response.status === 204 && init?.method === 'POST') return undefined as T;
  return response.json() as Promise<T>;
}

export interface CampaignDraft {
  title: string;
  code: string;
  apCap: number;
}

export interface RewardsOverview {
  campaigns: { id: string; title: string; code: string; status: string; scopeType: string }[];
  activity: {
    rules: {
      id: string;
      code: string;
      version: number;
      campaignId?: string;
      eventType: string;
      xpAmount: number;
      apAmount: number;
      perUserLimit?: number;
      status: 'draft' | 'active' | 'archived';
      conditions?: Record<string, unknown>;
    }[];
    budgets: { id: string; campaignId: string; apCap: number; apReserved: number; apSpent: number; fundingSource: string; approvedAt?: string }[];
    entries: Pick<RewardLedgerEntry, 'id' | 'accountId' | 'entryType' | 'currency' | 'signedDelta' | 'createdAt'>[];
  };
}

export interface RewardAppeal {
  id: string;
  entryId: string;
  currency: 'xp' | 'ap';
  signedDelta: number;
  entryType: RewardEntryType;
  entryAt: string;
  createdAt: string;
  reason: string;
  reply?: string;
  reviewedAt?: string;
}

export interface ReviewBudget {
  budgetId: string;
  code: string;
  title: string;
  revision: number;
  apCap: number;
}

export interface BudgetReview {
  budgetId: string;
  budgetApCap: number;
  budgetApReserved: number;
  budgetApSpent: number;
  ledgerGrantedAp: number;
  withinCap: boolean;
  consistent: boolean;
}

interface AccountReview {
  accountXpCached: number;
  ledgerXpSum: number;
  accountApNet: number;
  ledgerApSum: number;
  accountApReserved: number;
  redemptionReservedSum: number;
  accountApSpent: number;
  redemptionFulfilledSum: number;
  accountApReversed: number;
  ledgerReversedSum: number;
  consistent: boolean;
}

function validBudget(report: BudgetReview) {
  return report && typeof report.budgetId === 'string' &&
    typeof report.consistent === 'boolean' && typeof report.withinCap === 'boolean' &&
    [report.budgetApCap, report.budgetApSpent, report.budgetApReserved, report.ledgerGrantedAp].every(Number.isSafeInteger);
}

export function budgetSummary(r: BudgetReview) {
  const remaining = r.budgetApCap - r.budgetApSpent - r.budgetApReserved;
  const difference = r.budgetApSpent - r.ledgerGrantedAp;
  const state = r.consistent && r.withinCap ? 'متطابقة' : 'تحتاج مراجعة';
  return [state, `المصروف ${r.budgetApSpent} من ${r.budgetApCap}`, `المحجوز ${r.budgetApReserved}`,
    `سجل المنح ${r.ledgerGrantedAp} AP`, r.withinCap ? `المتبقي ${remaining} AP` : 'تجاوز السقف',
    difference !== 0 ? `فرق المصروف عن السجل ${difference} AP` : ''].filter(Boolean).join(' · ');
}

export type RedemptionReviewStatus='reserved'|'fulfilled'|'released'|'failed';
export interface RedemptionReviewCursor {createdAt:string;id:string}
export interface RedemptionReview { accountId:string; status:RedemptionReviewStatus; limit:number; hasMore:boolean; before?:RedemptionReviewCursor;nextCursor?:RedemptionReviewCursor;items:Array<{id:string;status:RedemptionReviewStatus;apAmount:string;createdAt:string;updatedAt:string}> }

const admin = '/api/v1/rewards/admin';

export const rewardsClient = {
  async redemptionReview(accountId:string,status:RedemptionReviewStatus,signal:AbortSignal,before:RedemptionReviewCursor|null=null):Promise<RedemptionReview>{
    const query=new URLSearchParams({status});
    if(before){query.set('beforeCreatedAt',before.createdAt);query.set('beforeId',before.id)}
    const {review}=await request<{review:RedemptionReview}>(admin+'/redemptions/'+encodeURIComponent(accountId)+'?'+query,{signal,cache:'no-store'});
    return validateRedemptionReview(review,accountId,status,before);
  },
  appeals(review: boolean, before: string, signal: AbortSignal) {
    const url = review ? admin + '/appeals' : '/api/v1/rewards/appeals';
    return request<{ appeals: RewardAppeal[] }>(url + (before ? '?before=' + encodeURIComponent(before) : ''), { signal });
  },
  sendAppeal(id: string, text: string, token: string, review: boolean) {
    const url = review ? admin + '/appeals/' + encodeURIComponent(id) + '/reply'
      : '/api/v1/rewards/appeals/' + encodeURIComponent(id);
    return request<void>(url, { method: 'POST', headers: csrfHeaders(token), body: JSON.stringify({ text }) });
  },
  async overview(signal: AbortSignal) {
    const [data, { killSwitch }] = await Promise.all([
      request<RewardsOverview>(admin + '/campaigns?activity=recent', { signal }),
      request<{ killSwitch: { enabled: boolean; reason?: string } }>(admin + '/settings/kill-switch', { signal }),
    ]);
    if (!Array.isArray(data.campaigns) || !Array.isArray(data.activity?.budgets) ||
        !Array.isArray(data.activity.rules) || !Array.isArray(data.activity.entries) || typeof killSwitch?.enabled !== 'boolean') {
      throw new Error('بيانات المكافآت غير مكتملة');
    }
    return { ...data, killSwitch };
  },
  saveDraft({ title, code, apCap }: CampaignDraft, token: string) {
    return request(admin + '/campaigns', {
      method: 'POST', headers: csrfHeaders(token),
      body: JSON.stringify({ title, code, apCap, status: 'draft', scopeType: 'platform', fundingSource: 'platform' }),
    });
  },
  async pendingBudgets(signal: AbortSignal) {
    const { budgets } = await request<{ budgets: ReviewBudget[] }>('/api/v1/rewards/finance/budgets', { signal });
    if (!Array.isArray(budgets) || budgets.some(b => !Number.isSafeInteger(b.apCap) || b.apCap < 0 ||
        !Number.isSafeInteger(b.revision) || b.revision < 1 || !b.budgetId || !b.title || !b.code)) {
      throw new Error('Invalid review queue');
    }
    return budgets;
  },
  approveBudget({ budgetId, revision, apCap }: ReviewBudget, token: string) {
    return request<void>('/api/v1/rewards/finance/budgets/' + encodeURIComponent(budgetId) + '/approve', {
      method: 'POST', headers: csrfHeaders(token), body: JSON.stringify({ revision, apCap }),
    });
  },
  async reconcileBudgets() {
    const { budgets } = await request<{ budgets: BudgetReview[] }>(admin + '/reconcile-budgets');
    if (!Array.isArray(budgets) || !budgets.every(validBudget)) throw new Error('Invalid budget review');
    return budgets;
  },
  async reconcileBudget(id: string) {
    const { budgetReconciliation: r } = await request<{ budgetReconciliation: BudgetReview }>(
      admin + '/reconcile-budget/' + encodeURIComponent(id));
    if (!validBudget(r) || r.budgetId !== id) throw new Error('Invalid budget review');
    return budgetSummary(r);
  },
  async reconcileAccount(id: string) {
    const { reconciliation: r } = await request<{ reconciliation: AccountReview & { accountId: string } }>(
      admin + '/reconcile/' + encodeURIComponent(id));
    const pairs: [string, number, number][] = [
      ['XP', r.accountXpCached, r.ledgerXpSum],
      ['AP المتاح', r.accountApNet, r.ledgerApSum],
      ['AP المحجوز', r.accountApReserved, r.redemptionReservedSum],
      ['AP المستبدل', r.accountApSpent, r.redemptionFulfilledSum],
      ['AP المعكوس', r.accountApReversed, r.ledgerReversedSum],
    ];
    if (r.accountId !== id || typeof r.consistent !== 'boolean' ||
        pairs.some(([, a, b]) => !Number.isSafeInteger(a) || !Number.isSafeInteger(b))) {
      throw new Error('Invalid account review');
    }
    const differences = pairs.filter(([, a, b]) => a !== b);
    const matches = r.consistent && differences.length === 0;
    const details = (matches ? pairs : differences).map(([label, a, b]) => `${label} في الحساب ${a} وفي السجل ${b}`);
    return [matches ? 'متطابقة' : 'تحتاج مراجعة', ...details].join(' · ');
  },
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
