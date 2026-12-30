// The report needs only the number of placed supervisors, not their identities.
// The existing paginated endpoint includes unplaced memberships, so its total
// cannot be presented as the placement count. Bound reads and fail closed
// if the roster changes or exceeds the supported report window.
export const MAX_HANDOVER_SUPERVISORS = 500;
const PAGE_SIZE = 50;

type PlacementPage = {
  supervisors: { userId: string; scope: 'school' | 'classes' | 'none' }[];
  total: number;
  page: number;
  limit: number;
};

export async function countSchoolSupervisorPlacements(fetchPage: (page: number) => Promise<PlacementPage>): Promise<number> {
  let count = 0;
  let expected: number | undefined;
  const seen = new Set<string>();
  for (let page = 1; page <= MAX_HANDOVER_SUPERVISORS / PAGE_SIZE; page++) {
    const result = await fetchPage(page);
    expected ??= result.total;
    if (!Number.isInteger(expected) || expected < 0 || expected > MAX_HANDOVER_SUPERVISORS ||
        result.total !== expected || result.page !== page || result.limit !== PAGE_SIZE ||
        !Array.isArray(result.supervisors) || result.supervisors.length > PAGE_SIZE) {
      throw new Error('supervisor roster outside bounded report');
    }
    for (const item of result.supervisors) {
      if (!item.userId || seen.has(item.userId) || !['school', 'classes', 'none'].includes(item.scope)) {
        throw new Error('changed supervisor roster');
      }
      seen.add(item.userId);
      if (item.scope !== 'none') count++;
    }
    if (seen.size === expected) return count;
    if (!result.supervisors.length || seen.size > expected) throw new Error('incomplete supervisor roster');
  }
  throw new Error('incomplete supervisor roster');
}
