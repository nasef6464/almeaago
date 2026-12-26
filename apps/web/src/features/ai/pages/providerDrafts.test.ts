import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProviderDrafts } from './providerDrafts.ts';
import type { AiProviderSetting } from '../api/ai-types.ts';

const baseline: AiProviderSetting = {
  provider: 'gemini', model: 'old', enabled: true, baseUrl: 'https://example.invalid',
  priority: 1, maxOutputTokens: 500, revision: 1, secretConfigured: false,
  health: { consecutiveFailures: 0, openUntil: null, lastError: '', lastSuccessAt: null, lastFailureAt: null, updatedAt: '' },
  createdAt: '', updatedAt: '',
};

test('provider refresh updates operational metadata but preserves dirty fields and revision', () => {
  const drafts = new ProviderDrafts();
  drafts.patch(baseline, 'model', 'draft');
  const incoming = { ...baseline, priority: 2, revision: 2, secretConfigured: true };
  const [merged] = drafts.merge([incoming]);
  assert.equal(merged.model, 'draft');
  assert.equal(merged.priority, 2);
  assert.equal(merged.secretConfigured, true);
  assert.equal(merged.revision, 1);
  drafts.refreshConflict('gemini');
  assert.equal(drafts.merge([incoming])[0].revision, 2);
  assert.equal(drafts.merge([incoming])[0].model, 'draft');
});

test('successful save preserves fields edited while request was in flight', () => {
  const drafts = new ProviderDrafts();
  drafts.patch(baseline, 'model', 'submitted');
  const [submitted] = drafts.merge([baseline]);
  drafts.patch(submitted, 'priority', 7);
  const saved = drafts.saved(submitted, { ...baseline, model: 'submitted', revision: 2 });
  assert.equal(saved.model, 'submitted');
  assert.equal(saved.priority, 7);
  assert.equal(saved.revision, 2);
  assert.equal(drafts.merge([{ ...saved, priority: 1 }])[0].priority, 7);
});
