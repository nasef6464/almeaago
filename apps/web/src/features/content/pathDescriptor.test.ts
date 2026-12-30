import assert from 'node:assert/strict';
import test from 'node:test';
import { pathDescriptorFromPaths, pathDescriptorFromTaxonomy } from './pathDescriptor.ts';

const paths = [
  { id: 'p-qudurat', code: 'QDR', name: 'القدرات' },
  { id: 'p-tahsili', code: 'TAH', name: 'التحصيلي' },
  { id: 'p-name-only', name: 'مسار بلا رمز' },
];

test('resolves the path code and name the presentation rule reads', () => {
  assert.equal(pathDescriptorFromTaxonomy(paths, 'p-qudurat'), 'QDR القدرات');
  assert.equal(pathDescriptorFromTaxonomy(paths, 'p-tahsili'), 'TAH التحصيلي');
  assert.equal(pathDescriptorFromTaxonomy(paths, 'p-name-only'), 'مسار بلا رمز');
});

test('an unknown, blank or missing path resolves to undefined instead of guessing', () => {
  assert.equal(pathDescriptorFromTaxonomy(paths, 'missing'), undefined);
  assert.equal(pathDescriptorFromTaxonomy(paths, '   '), undefined);
  assert.equal(pathDescriptorFromTaxonomy(paths, null), undefined);
  assert.equal(pathDescriptorFromTaxonomy(paths, undefined), undefined);
  assert.equal(pathDescriptorFromTaxonomy([], 'p-qudurat'), undefined);
  assert.equal(pathDescriptorFromTaxonomy(null, 'p-qudurat'), undefined);
});

test('trims ids so URL parameters with stray spaces still match', () => {
  assert.equal(pathDescriptorFromTaxonomy(paths, ' p-qudurat '), 'QDR القدرات');
});

test('the taxonomy-typed helper keeps the same result', () => {
  assert.equal(pathDescriptorFromPaths(paths as never, 'p-tahsili'), 'TAH التحصيلي');
  assert.equal(pathDescriptorFromPaths(undefined, 'p-tahsili'), undefined);
});
