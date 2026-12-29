import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosticDraftTemplate } from './diagnosticDraftTemplate.ts';

test('diagnostic templates distinguish baseline and follow-up without claiming readiness', () => {
  const baseline = diagnosticDraftTemplate('baseline', 'الرياضيات');
  const followup = diagnosticDraftTemplate('followup', 'الرياضيات');
  assert.match(baseline.title, /قبلي.*الرياضيات/);
  assert.match(followup.title, /بعدي.*الرياضيات/);
  assert.match(baseline.description, /ليس درجة رسمية/);
  assert.match(followup.description, /ليس درجة رسمية/);
  assert.notEqual(baseline.title, followup.title);
});
