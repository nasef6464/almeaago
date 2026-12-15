import assert from 'node:assert/strict';
import test from 'node:test';
import { printDocumentUrl } from './printDocumentUrl.ts';

// The in-view switch between sheet and key must pin the displayed
// version; the first open stays unpinned (published/current).
test('unpinned print request carries only the variant', () => {
  assert.equal(
    printDocumentUrl('abc', 'student', null),
    '/api/v1/assessments/abc/print?variant=student',
  );
});

test('pinned print request carries the exact displayed version for both variants', () => {
  assert.equal(
    printDocumentUrl('abc', 'answer-key', 1),
    '/api/v1/assessments/abc/print?variant=answer-key&version=1',
  );
  assert.equal(
    printDocumentUrl('abc', 'student', 1),
    '/api/v1/assessments/abc/print?variant=student&version=1',
  );
});

test('draft preview is explicit, distribution stays the default', () => {
  assert.equal(
    printDocumentUrl('abc', 'student', null, 'preview'),
    '/api/v1/assessments/abc/print?variant=student&mode=preview',
  );
  assert.equal(
    printDocumentUrl('abc', 'answer-key', 3, 'preview'),
    '/api/v1/assessments/abc/print?variant=answer-key&version=3&mode=preview',
  );
  assert.equal(
    printDocumentUrl('abc', 'student', 2, 'distribution'),
    '/api/v1/assessments/abc/print?variant=student&version=2',
  );
});
