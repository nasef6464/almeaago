import assert from 'node:assert/strict';
import test from 'node:test';
import { dedupeResultRows } from './supervisorResults.ts';

test('supervisor result rows show each targeted student once with the latest row kept', () => {
  const rows = [
    { studentId: 'student-1', studentName: 'طالب تجريبي', score: 50, attemptCount: 1 },
    { studentId: 'student-2', studentName: 'طالب آخر', score: 100, attemptCount: 1 },
    { studentId: 'student-1', studentName: 'طالب تجريبي', score: 100, attemptCount: 2 },
  ];
  assert.deepEqual(dedupeResultRows(rows), [rows[2], rows[1]]);
});

test('supervisor result rows keep distinct students and empty lists unchanged', () => {
  assert.deepEqual(dedupeResultRows([]), []);
  const rows = [{ studentId: 'a' }, { studentId: 'b' }];
  assert.deepEqual(dedupeResultRows(rows), rows);
});
