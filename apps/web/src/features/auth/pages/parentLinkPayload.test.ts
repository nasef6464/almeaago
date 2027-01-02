import assert from 'node:assert/strict';
import test from 'node:test';
import { clearsParentLinks, parentLinkPatch } from './parentLinkPayload.ts';

test('parent links sent only for parent role and only when changed', () => {
  assert.deepEqual(parentLinkPatch('teacher', ['a'], ['b']), {});
  assert.deepEqual(parentLinkPatch('parent', ['a', 'b'], ['b', 'a']), {});
  assert.deepEqual(parentLinkPatch('parent', undefined, []), {});
  assert.deepEqual(parentLinkPatch('parent', ['a'], ['a', 'b']), { linkedStudentIds: ['a', 'b'] });
  assert.deepEqual(parentLinkPatch('parent', ['a'], []), { linkedStudentIds: [] });
});

test('clearing a non-empty parent link list is detectable for confirmation', () => {
  assert.equal(clearsParentLinks(['a'], []), true);
  assert.equal(clearsParentLinks([], []), false);
  assert.equal(clearsParentLinks(undefined, ['a']), false);
});
