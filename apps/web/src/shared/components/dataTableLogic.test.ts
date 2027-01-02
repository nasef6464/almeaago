import assert from 'node:assert/strict';
import test from 'node:test';
import { clampPage, defaultScrollLabel, isRowActivationKey, nextSort, pageCount, sortRows } from './dataTableLogic.ts';

const rows = [
  { id: 'a', name: 'سارة', score: 10 },
  { id: 'b', name: 'أحمد', score: null as number | null },
  { id: 'c', name: 'خالد', score: 10 },
  { id: 'd', name: 'منى', score: 3 },
];

test('sortRows sorts numbers ascending, nulls last, stable for ties, without mutating input', () => {
  const sorted = sortRows(rows, (row) => row.score, 'asc');
  assert.deepEqual(sorted.map((row) => row.id), ['d', 'a', 'c', 'b']);
  assert.deepEqual(rows.map((row) => row.id), ['a', 'b', 'c', 'd']);
});

test('sortRows sorts descending with nulls still last', () => {
  const sorted = sortRows(rows, (row) => row.score, 'desc');
  assert.deepEqual(sorted.map((row) => row.id), ['a', 'c', 'd', 'b']);
});

test('sortRows compares Arabic strings with locale collation and booleans', () => {
  const byName = sortRows(rows, (row) => row.name, 'asc');
  assert.equal(byName[0].name, 'أحمد');
  const flags = [{ id: 'x', on: true }, { id: 'y', on: false }];
  assert.deepEqual(sortRows(flags, (row) => row.on, 'asc').map((row) => row.id), ['y', 'x']);
});

test('nextSort cycles asc -> desc -> asc on same column and starts asc on a new column', () => {
  assert.deepEqual(nextSort(null, 'name'), { columnId: 'name', direction: 'asc' });
  assert.deepEqual(nextSort({ columnId: 'name', direction: 'asc' }, 'name'), { columnId: 'name', direction: 'desc' });
  assert.deepEqual(nextSort({ columnId: 'name', direction: 'desc' }, 'name'), { columnId: 'name', direction: 'asc' });
  assert.deepEqual(nextSort({ columnId: 'name', direction: 'desc' }, 'score'), { columnId: 'score', direction: 'asc' });
});

test('pageCount and clampPage keep pagination inside bounds', () => {
  assert.equal(pageCount(0, 50), 1);
  assert.equal(pageCount(51, 50), 2);
  assert.equal(pageCount(100, 50), 2);
  assert.equal(clampPage(0, 5), 1);
  assert.equal(clampPage(9, 5), 5);
  assert.equal(clampPage(3, 5), 3);
  assert.equal(clampPage(Number.NaN, 5), 1);
});

test('clickable rows activate from the keyboard and scroll regions get a default label', () => {
  assert.equal(isRowActivationKey('Enter'), true);
  assert.equal(isRowActivationKey(' '), true);
  assert.equal(isRowActivationKey('Tab'), false);
  assert.equal(isRowActivationKey('a'), false);
  assert.equal(defaultScrollLabel('جدول الطلاب'), 'جدول الطلاب، مرّر أفقيًا لعرض كل الأعمدة');
});
