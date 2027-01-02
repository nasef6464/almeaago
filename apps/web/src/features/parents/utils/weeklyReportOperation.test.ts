import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearWeeklyReportOperation,
  weeklyReportOperationId,
  type OperationStorage,
} from './weeklyReportOperation.ts';

function fakeStorage(): OperationStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

test('operation identity is stable across retries until cleared after success', () => {
  const storage = fakeStorage();
  let counter = 0;
  const createId = () => `018f0000-0000-7000-b000-00000000000${++counter}`;
  const first = weeklyReportOperationId(storage, 'parent-1', createId);
  // Lost response / partial failure: the retry reuses the same identity.
  assert.equal(weeklyReportOperationId(storage, 'parent-1', createId), first);
  // A different parent never shares the identity.
  assert.notEqual(weeklyReportOperationId(storage, 'parent-2', createId), first);
  // After confirmed success the next manual send is a new operation.
  clearWeeklyReportOperation(storage, 'parent-1');
  assert.notEqual(weeklyReportOperationId(storage, 'parent-1', createId), first);
});

test('a corrupted stored identity is replaced, never sent', () => {
  const storage = fakeStorage();
  storage.setItem('almeaa.parentWeeklyReportOperation.v1:parent-1', 'not-a-uuid');
  const id = weeklyReportOperationId(storage, 'parent-1', () => '018f0000-0000-7000-b000-0000000000ff');
  assert.equal(id, '018f0000-0000-7000-b000-0000000000ff');
});
