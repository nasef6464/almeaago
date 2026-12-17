import assert from 'node:assert/strict';
import test from 'node:test';
import { courseOfferReadinessIssue } from './courseOfferReadiness.ts';

test('course offer readiness accepts only active visible paid/free offers', () => {
  assert.equal(courseOfferReadinessIssue(null), 'لا يوجد منتج تجاري مرتبط');
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: true, accessMode: 'paid', priceMinor: 5000 }), null);
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: true, accessMode: 'free', priceMinor: 0 }), null);
  assert.equal(courseOfferReadinessIssue({ status: 'inactive', isVisible: true, accessMode: 'paid', priceMinor: 5000 }), 'عرض التجارة غير نشط أو غير ظاهر');
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: false, accessMode: 'paid', priceMinor: 5000 }), 'عرض التجارة غير نشط أو غير ظاهر');
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: true, accessMode: 'paid', priceMinor: 0 }), 'عرض التجارة غير مكتمل');
  assert.equal(courseOfferReadinessIssue({ status: 'active', isVisible: true, accessMode: 'free', priceMinor: 100 }), 'عرض التجارة غير مكتمل');
});
