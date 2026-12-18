import test from 'node:test';
import assert from 'node:assert/strict';
import { createUuid, parseEndOfDayISO } from './supervisorTestsUtils.ts';

test('parseEndOfDayISO maps a date-only value to local end of day and rejects invalid input', () => {
  assert.equal(parseEndOfDayISO('2026-12-18'), new Date(2026, 11, 18, 23, 59, 59, 999).toISOString());
  assert.equal(parseEndOfDayISO('2026-12-18T10:20:30.000Z'), '2026-12-18T10:20:30.000Z');
  assert.equal(parseEndOfDayISO('  '), null);
  assert.equal(parseEndOfDayISO('not-a-date'), null);
});

test('createUuid returns distinct RFC 4122 version 4 identifiers', () => {
  const first = createUuid();
  const second = createUuid();
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(second, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(first, second);
});
