import assert from 'node:assert/strict';
import test from 'node:test';
import { courseOfferReadinessIssue, summarizeCourseAccess } from './courseOfferReadiness.ts';

test('course offer readiness accepts only active visible paid/free offers', () => {
  assert.equal(courseOfferReadinessIssue(null), 'لا يوجد منتج تجاري مرتبط');
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: true, accessMode: 'paid', priceMinor: 5000 }), null);
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: true, accessMode: 'free', priceMinor: 0 }), null);
  assert.equal(courseOfferReadinessIssue({ status: 'inactive', isVisible: true, accessMode: 'paid', priceMinor: 5000 }), 'عرض التجارة غير نشط أو غير ظاهر');
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: false, accessMode: 'paid', priceMinor: 5000 }), 'عرض التجارة غير نشط أو غير ظاهر');
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: true, accessMode: 'paid', priceMinor: 0 }), 'عرض التجارة غير مكتمل');
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: true, accessMode: 'free', priceMinor: 100 }), 'عرض التجارة غير مكتمل');
});


test('course preview summary counts active placements and warns when all are previews outside a configured free course', () => {
  const modules = [
    { status: 'active' as const, lessons: [{ isPreview: true }, { isPreview: true }] },
    { status: 'archived' as const, lessons: [{ isPreview: false }] },
  ];
  const paid = { status: 'active' as const, isVisible: true, accessMode: 'paid' as const, priceMinor: 5000 };
  const free = { status: 'active' as const, isVisible: true, accessMode: 'free' as const, priceMinor: 0 };
  assert.deepEqual(summarizeCourseAccess(modules, paid), { activeModules: 1, total: 2, previews: 2, nonPreviews: 0, allPreviewWarning: true });
  assert.equal(summarizeCourseAccess(modules, undefined).allPreviewWarning, true);
  assert.equal(summarizeCourseAccess(modules, free).allPreviewWarning, false);
  assert.equal(summarizeCourseAccess([{status:'active', lessons:[{isPreview:false}]}], paid).allPreviewWarning, false);
  assert.equal(summarizeCourseAccess([{status:'archived', lessons:[{isPreview:true}]}], paid).total, 0);
});
