import test from 'node:test';
import assert from 'node:assert/strict';
import { countSchoolSupervisorPlacements } from './schoolHandoverDomain.ts';

const unplaced = (id: number) => ({ userId: String(id), scope: 'none' as const });
const placed = (id: number) => ({ userId: String(id), scope: 'school' as const });

test('handover counts placements, not all active memberships, and empty is zero', async () => {
  let reads = 0;
  assert.equal(await countSchoolSupervisorPlacements(async page => {
    reads++;
    return { page, limit: 50, total: 51, supervisors: page === 1 ? [placed(0), ...Array.from({ length: 49 }, (_, index) => unplaced(index + 1))] : [placed(50)] };
  }), 2);
  assert.equal(reads, 2);
  assert.equal(await countSchoolSupervisorPlacements(async page => ({ page, limit: 50, total: 0, supervisors: [] })), 0);
});

test('handover rejects an oversized roster without requesting further pages', async () => {
  let reads = 0;
  await assert.rejects(countSchoolSupervisorPlacements(async page => {
    reads++;
    return { page, limit: 50, total: 501, supervisors: [] };
  }), /bounded/);
  assert.equal(reads, 1);
});

test('handover rejects changed totals, duplicate identities and incomplete pages instead of partial counts', async () => {
  await assert.rejects(countSchoolSupervisorPlacements(async page => ({ page, limit: 50, total: page === 1 ? 2 : 3, supervisors: [placed(page)] })), /bounded/);
  await assert.rejects(countSchoolSupervisorPlacements(async page => ({ page, limit: 50, total: 2, supervisors: [placed(1)] })), /changed/);
  await assert.rejects(countSchoolSupervisorPlacements(async page => ({ page, limit: 50, total: 1, supervisors: [] })), /incomplete/);
});
