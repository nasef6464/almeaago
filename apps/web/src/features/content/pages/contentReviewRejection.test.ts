import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const contentPage = readFileSync(new URL('./ContentAdminPage.tsx', import.meta.url), 'utf8');
const contentDataHook = readFileSync(
  new URL('../hooks/useContentAdminData.ts', import.meta.url),
  'utf8',
);
const contentModals = readFileSync(
  new URL('../components/ContentAdminModals.tsx', import.meta.url),
  'utf8',
);
const contentModeration = readFileSync(
  new URL('../hooks/useContentModeration.ts', import.meta.url),
  'utf8',
);
const questionPage = readFileSync(
  new URL('../../questionbank/pages/QuestionBankAdminPage.tsx', import.meta.url),
  'utf8',
);
const questionRejectionDialog = readFileSync(
  new URL('../../questionbank/components/QuestionRejectionDialog.tsx', import.meta.url),
  'utf8',
);
const contentClient = readFileSync(new URL('../api/content-client.ts', import.meta.url), 'utf8');
const questionClient = readFileSync(
  new URL('../../questionbank/api/questionbank-client.ts', import.meta.url),
  'utf8',
);

// Rejection reasons are collected in an in-page dialog, never window.prompt,
// and confirming stays disabled until a non-empty reason is written.
test('content rejection uses an in-page dialog with a required reason', () => {
  assert.doesNotMatch(contentPage, /window\.prompt/);
  assert.doesNotMatch(contentModals, /window\.prompt/);
  assert.match(contentPage, /rejectionTarget/);
  assert.match(contentPage, /<ContentRejectionDialog/);
  assert.match(contentModals, /<textarea[^>]*value=\{rejectionNotes\}/s);
  assert.match(contentModals, /disabled=\{[^}]*!rejectionNotes\.trim\(\)/);
});

// The content approval queue also lists pending-review questions (bounded),
// kept in separate state so question rows are never mistaken for library rows,
// with approve/reject through the same dialog.
test('approval queue includes bounded pending questions in separate state', () => {
  assert.match(contentPage, /reviewQuestions/);
  assert.match(
    contentDataHook,
    /questionBankClient\.list\(\{(?=[^}]*workflowStatus: 'pending_review')(?=[^}]*limit: 50)[^}]*\}/s,
  );
  assert.match(contentModeration, /kind: 'question'/);
});

// Question-bank row, detail and bulk rejection all open the same dialog and
// send the written notes instead of an empty reviewerNotes.
test('question bank rejection collects notes for row, detail and bulk', () => {
  assert.match(questionPage, /rejectionTarget/);
  assert.match(questionPage, /<QuestionRejectionDialog/);
  assert.match(questionRejectionDialog, /<textarea[^>]*value=\{rejectionNotes\}/s);
  assert.match(questionRejectionDialog, /disabled=\{[^}]*!rejectionNotes\.trim\(\)/);
  assert.doesNotMatch(questionPage, /workflow\('rejected', id\)/);
  assert.doesNotMatch(questionPage, /workflow\('rejected', row\.id\)/);
  assert.doesNotMatch(questionPage, /workflow\('rejected'\)/);
  assert.doesNotMatch(questionPage, /nextStatus, '', csrf/);
});

// Clients surface the honest authorNotified flag from workflow responses.
test('workflow clients expose authorNotified', () => {
  assert.match(questionClient, /authorNotified\?:boolean/);
  assert.match(contentClient, /authorNotified\?: boolean/);
});
