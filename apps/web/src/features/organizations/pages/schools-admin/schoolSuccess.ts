import type { SchoolContractData } from '../../api/organizations-client';

const DAY_MS = 86_400_000;

export type ContractHealth = 'unknown' | 'missing' | 'inactive' | 'upcoming' | 'expired' | 'renewal_due' | 'active';

export function contractHealth(contract: SchoolContractData | null, known: boolean, now: number): ContractHealth {
  if (!known) return 'unknown';
  if (!contract) return 'missing';
  const from = contract.validFrom === null ? null : Date.parse(contract.validFrom);
  const until = contract.validUntil === null ? null : Date.parse(contract.validUntil);
  if ((from !== null && !Number.isFinite(from)) || (until !== null && !Number.isFinite(until))
      || (from !== null && until !== null && until < from) || !Number.isFinite(now)) return 'unknown';
  if (contract.status === 'expired') return 'expired';
  if (contract.status === 'inactive') return 'inactive';
  if (contract.status !== 'active') return 'unknown';
  if (until !== null && now > until) return 'expired';
  if (from !== null && now < from) return 'upcoming';
  if (until !== null && until - now <= 30 * DAY_MS) return 'renewal_due';
  return 'active';
}

export type CapacityState = { state: 'unknown' } | { state: 'unconfigured'; occupied: number } |
  { state: 'available' | 'near_limit' | 'full'; occupied: number; limit: number; remaining: number };

export function capacityState(occupied: number | null, limit: number | undefined, maximum: number): CapacityState {
  if (occupied === null || !Number.isSafeInteger(occupied) || occupied < 0) return { state: 'unknown' };
  if (limit === undefined) return { state: 'unconfigured', occupied };
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > maximum) return { state: 'unknown' };
  return {
    state: occupied >= limit ? 'full' : occupied * 10 >= limit * 9 ? 'near_limit' : 'available',
    occupied, limit, remaining: Math.max(0, limit - occupied),
  };
}
