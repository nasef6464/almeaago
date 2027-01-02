import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeTaxonomyCore, normalizeTaxonomyFull } from './taxonomy-normalize.ts';

test('partial taxonomy bootstrap degrades to empty lists instead of crashing consumers', () => {
  // Regression: a phase=full payload without skills/sections crashed
  // question-bank screens on taxonomy.skills.filter.
  assert.deepEqual(
    normalizeTaxonomyFull({ paths: [], subjects: [] } as never),
    { paths: [], levels: [], subjects: [], sections: [], skills: [] },
  );
  assert.deepEqual(
    normalizeTaxonomyCore({} as never),
    { paths: [], levels: [], subjects: [] },
  );
});

test('complete taxonomy bootstrap passes through unchanged', () => {
  const full = {
    paths: [{ id: 'p1' }],
    levels: [{ id: 'l1' }],
    subjects: [{ id: 's1' }],
    sections: [{ id: 'sec1' }],
    skills: [{ id: 'k1' }],
  };
  assert.deepEqual(normalizeTaxonomyFull(full as never), full);
});
