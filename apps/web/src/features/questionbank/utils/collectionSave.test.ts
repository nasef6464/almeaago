import assert from 'node:assert/strict';
import test from 'node:test';
import { collectionSavePayload, collectionSaveFailure } from './collectionSave.ts';

const bank = { id: '', pathId: 'path', subjectId: 'subject', name: 'الأكثر تكرارًا', color: 'blue', showPractice: true, showSkills: false, showExams: true, showMocks: false, showLibrary: false, rule: { source: '', year: null } };

test('new bank without library is compatible with the strict old DTO and does not mutate the form', () => {
  const payload = collectionSavePayload(bank);
  assert.equal(Object.hasOwn(payload, 'showLibrary'), false);
  assert.equal(bank.showLibrary, false);
  assert.equal(payload.name, bank.name);
  assert.equal(payload.showExams, true);
  assert.deepEqual(payload.rule, bank.rule);
});
test('explicit library enable is never silently dropped', () => {
  assert.equal(collectionSavePayload({ ...bank, showLibrary: true }).showLibrary, true);
  assert.equal(collectionSavePayload({ ...bank, id: 'existing', showLibrary: true }, {}).showLibrary, true);
});
test('modern update preserves an explicit library disable', () => {
  assert.equal(collectionSavePayload({ ...bank, id: 'existing' }, { showLibrary: true }).showLibrary, false);
  assert.equal(collectionSavePayload({ ...bank, id: 'existing' }, { showLibrary: false }).showLibrary, false);
  assert.equal(collectionSavePayload({ ...bank, id: 'existing' }).showLibrary, false);
});
test('legacy update omits unsupported false or absent library flag', () => {
  assert.equal(Object.hasOwn(collectionSavePayload({ ...bank, id: 'legacy' }, {}), 'showLibrary'), false);
  const { showLibrary, ...legacy } = bank;
  assert.equal(Object.hasOwn(collectionSavePayload({ ...legacy, id: 'legacy' }, {}), 'showLibrary'), false);
});
test('error text separates validation, permission, conflict and server failure without exposing internals', () => {
  assert.match(collectionSaveFailure({ status: 400 }, false), /توافق إصدار/);
  assert.match(collectionSaveFailure({ status: 400 }, true), /خدمة المكتبة/);
  assert.match(collectionSaveFailure({ status: 403 }, false), /صلاحية/);
  assert.match(collectionSaveFailure({ status: 409 }, false), /تعارض/);
  assert.match(collectionSaveFailure({ status: 500 }, false), /الخادم/);
  assert.match(collectionSaveFailure(new Error('secret'), false), /تعذر تأكيد/);
  assert.doesNotMatch(collectionSaveFailure(new Error('secret'), false), /secret/);
});
