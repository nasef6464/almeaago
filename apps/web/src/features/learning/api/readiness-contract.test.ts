import test from 'node:test';
import assert from 'node:assert/strict';

import { parseMasteryReadiness } from './readiness-contract.ts';

const valid = {
  score: 54,
  status: 'building',
  mastery: 40,
  coverage: 1,
  evidenceConfidence: 1,
  recency: 1,
  totalSkills: 1,
  reliableSkills: 1,
  totalEvidence: 3,
  explanation: 'استمر في العلاج والتدريب قبل إعادة القياس.',
  policyVersion: 'policy-v1',
  evaluatedAt: '2026-06-15T10:00:00Z',
};

test('parseMasteryReadiness accepts the complete server contract', () => {
  assert.deepEqual(parseMasteryReadiness(valid), valid);
  assert.equal(parseMasteryReadiness(null), null);
});

test('parseMasteryReadiness rejects missing or corrupt evaluatedAt', () => {
  const { evaluatedAt: _evaluatedAt, ...missing } = valid;
  assert.throws(() => parseMasteryReadiness(missing), /Invalid mastery readiness/);
  assert.throws(
    () => parseMasteryReadiness({ ...valid, evaluatedAt: 'not-a-date' }),
    /Invalid mastery readiness/,
  );
  assert.throws(
    () => parseMasteryReadiness({ ...valid, evaluatedAt: '' }),
    /Invalid mastery readiness/,
  );
});

test('parseMasteryReadiness rejects other contract breaches', () => {
  const { policyVersion: _policyVersion, ...missingPolicy } = valid;
  assert.throws(() => parseMasteryReadiness(missingPolicy), /Invalid mastery readiness/);
  assert.throws(
    () => parseMasteryReadiness({ ...valid, status: 'unknown' }),
    /Invalid mastery readiness/,
  );
  assert.throws(
    () => parseMasteryReadiness({ ...valid, totalEvidence: -1 }),
    /Invalid mastery readiness/,
  );
  assert.throws(() => parseMasteryReadiness({}), /Invalid mastery readiness/);
});
