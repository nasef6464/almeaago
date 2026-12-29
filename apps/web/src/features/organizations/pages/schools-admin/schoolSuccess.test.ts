import test from 'node:test';
import assert from 'node:assert/strict';
import type { SchoolContractData } from '../../api/organizations-client.ts';
import { contractHealth, capacityState } from './schoolSuccess.ts';

const now = Date.parse('2026-12-29T03:00:00Z');
const contract: SchoolContractData = {
  id: 'contract', schoolId: 'school', status: 'active', modules: [],
  validFrom: null, validUntil: null, revision: 1, createdAt: '', updatedAt: '',
};

test('contract health distinguishes failed, missing, inactive, future, expired and renewal states', () => {
  assert.equal(contractHealth(null, false, now), 'unknown');
  assert.equal(contractHealth(contract, false, now), 'unknown');
  assert.equal(contractHealth(null, true, now), 'missing');
  assert.equal(contractHealth({...contract, status: 'inactive'}, true, now), 'inactive');
  assert.equal(contractHealth({...contract, status: 'expired'}, true, now), 'expired');
  assert.equal(contractHealth({...contract, validFrom: new Date(now + 1).toISOString()}, true, now), 'upcoming');
  assert.equal(contractHealth({...contract, validUntil: new Date(now - 1).toISOString()}, true, now), 'expired');
  assert.equal(contractHealth({...contract, validUntil: new Date(now).toISOString()}, true, now), 'renewal_due');
  assert.equal(contractHealth({...contract, validUntil: new Date(now + 30 * 86400000).toISOString()}, true, now), 'renewal_due');
  assert.equal(contractHealth({...contract, validUntil: new Date(now + 31 * 86400000).toISOString()}, true, now), 'active');
  assert.equal(contractHealth(contract, true, now), 'active');
  assert.equal(contractHealth({...contract, validUntil: 'invalid'}, true, now), 'unknown');
});

test('capacity is never inferred from absent, invalid or unknown data; boundary and over-capacity remain visible', () => {
  assert.deepEqual(capacityState(null, 50, 100000), {state: 'unknown'});
  assert.deepEqual(capacityState(0, undefined, 100000), {state: 'unconfigured', occupied: 0});
  assert.deepEqual(capacityState(0, 0, 100000), {state: 'unknown'});
  assert.equal(capacityState(5, 100001, 100000).state, 'unknown');
  assert.equal(capacityState(89, 100, 100000).state, 'available');
  assert.equal(capacityState(90, 100, 100000).state, 'near_limit');
  assert.deepEqual(capacityState(102, 100, 100000), {state: 'full', occupied:102, limit:100, remaining:0});
});
