import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COURSE_EDITOR_TAB_DEFS,
  parseCoursePresentation,
  sortModules,
  validateCourseOfferInput,
} from './courseEditorHelpers.ts';

test('parseCoursePresentation handles JSON string, defaults, and invalid JSON safely', () => {
  const parsed = parseCoursePresentation(
    JSON.stringify({
      originalPrice: 199,
      fakeStudentsCount: 40,
      fakeRating: 4.8,
      trailerVideoUrl: 'https://youtu.be/abc',
      category: 'التحصيلي',
      files: [{ id: 'f1', title: 'ملخص', size: '2MB', access: 'free_preview' }],
    }),
  );
  assert.equal(parsed.originalPrice, 199);
  assert.equal(parsed.fakeStudentsCount, 40);
  assert.equal(parsed.fakeRating, 4.8);
  assert.equal(parsed.category, 'التحصيلي');
  assert.equal(parsed.files.length, 1);

  const fallback = parseCoursePresentation('{invalid-json');
  assert.equal(fallback.originalPrice, 0);
  assert.equal(fallback.fakeRating, 5.0);
  assert.equal(fallback.category, 'القدرات العامة');
  assert.deepEqual(fallback.files, []);
});

test('validateCourseOfferInput enforces explicit mode, valid decimal price, and 3-letter currency', () => {
  assert.equal(validateCourseOfferInput('', '100', 'SAR').ok, false);
  assert.equal(validateCourseOfferInput('paid', '0', 'SAR').ok, false);
  assert.equal(validateCourseOfferInput('paid', '99.999', 'SAR').ok, false);

  const freeOffer = validateCourseOfferInput('free', '', 'ر.س');
  assert.deepEqual(freeOffer, { ok: true, accessMode: 'free', priceMinor: 0, currencyCode: 'SAR' });

  const paidOffer = validateCourseOfferInput('paid', '149.50', 'sar');
  assert.deepEqual(paidOffer, { ok: true, accessMode: 'paid', priceMinor: 14950, currencyCode: 'SAR' });
});

test('sortModules sorts deterministically by sortOrder then id, and tab config lists all 6 tabs', () => {
  const sorted = sortModules([
    { id: 'm-b', courseId: 'c1', title: 'B', description: '', sortOrder: 2, status: 'active', lessons: [] },
    { id: 'm-c', courseId: 'c1', title: 'C', description: '', sortOrder: 1, status: 'active', lessons: [] },
    { id: 'm-a', courseId: 'c1', title: 'A', description: '', sortOrder: 1, status: 'active', lessons: [] },
  ]);
  assert.deepEqual(sorted.map((m) => m.id), ['m-a', 'm-c', 'm-b']);
  assert.equal(COURSE_EDITOR_TAB_DEFS.length, 6);
});
