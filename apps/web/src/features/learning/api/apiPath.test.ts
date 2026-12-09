import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeApiPath, isGatewayNotFoundMessage } from './apiPath.ts';

test('normalizeApiPath strips a trailing slash before the query string', () => {
  assert.equal(
    normalizeApiPath('/api/v1/study-plans/?pathId=p1'),
    '/api/v1/study-plans?pathId=p1',
  );
});

test('normalizeApiPath strips a bare trailing slash', () => {
  assert.equal(normalizeApiPath('/api/v1/study-plans/'), '/api/v1/study-plans');
  assert.equal(normalizeApiPath('/api/v1/session-bookings/'), '/api/v1/session-bookings');
});

test('normalizeApiPath leaves canonical paths untouched', () => {
  assert.equal(normalizeApiPath('/api/v1/study-plans'), '/api/v1/study-plans');
  assert.equal(
    normalizeApiPath('/api/v1/study-plans?pathId=p1'),
    '/api/v1/study-plans?pathId=p1',
  );
  assert.equal(
    normalizeApiPath('/api/v1/study-plans/abc-123'),
    '/api/v1/study-plans/abc-123',
  );
});

test('normalizeApiPath leaves non-API paths untouched', () => {
  assert.equal(normalizeApiPath('/health/ready/'), '/health/ready/');
  assert.equal(normalizeApiPath('/dashboard/'), '/dashboard/');
});

test('isGatewayNotFoundMessage matches only the Vercel edge message', () => {
  assert.equal(isGatewayNotFoundMessage('The page could not be found'), true);
  assert.equal(isGatewayNotFoundMessage('  The page could not be found '), true);
  assert.equal(isGatewayNotFoundMessage('الصفحة غير موجودة'), false);
  assert.equal(isGatewayNotFoundMessage('study plan not found'), false);
});
