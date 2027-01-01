import assert from 'node:assert/strict';
import test from 'node:test';
import type { SkillProgress } from '../../api/learning-client';
import { examReadinessChecklist } from './examReadinessChecklist.ts';

const now = Date.parse('2027-01-01T00:00:00Z');
const row = (patch: Partial<SkillProgress>): SkillProgress => ({
  pathId: 'p', subjectId: 's', skillId: 'k', topicId: 't', mastery: 80,
  status: 'good', attempts: 3, evidenceCount: 3,
  lastEvidenceAt: new Date(now - 86_400_000).toISOString(), recommendedAction: '', ...patch,
});

test('checklist gates require measured, unsupported, fresh displayed evidence', () => {
  const ready = examReadinessChecklist([row({}), row({ skillId: 'k2', status: 'average' })], now);
  assert.deepEqual(ready.gates.map((g) => g.done), [true, true]);
  const gap = examReadinessChecklist([
    row({ status: 'weak' }),
    row({ skillId: 'k2', evidenceCount: 1 }),
    row({ skillId: 'k3', lastEvidenceAt: new Date(now - 61 * 86_400_000).toISOString() }),
  ], now);
  assert.deepEqual(gap.gates.map((g) => g.done), [false, false]);
  assert.equal(gap.support, 1);
  assert.equal(gap.staleOrInsufficient, 2);
  assert.deepEqual(examReadinessChecklist([], now).gates.map((g) => g.done), [false, false]);
});
