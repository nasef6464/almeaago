import assert from 'node:assert/strict';
import test from 'node:test';
import { canPrintDocument } from './printDocumentGate.ts';

test('course certificate prints only when the verified code matches the requested code', () => {
  assert.equal(canPrintDocument({ kind: 'course-certificate', requestedCode: 'CERT-1', verifiedCode: 'cert-1' }), true);
  assert.equal(canPrintDocument({ kind: 'course-certificate', requestedCode: 'CERT-1', verifiedCode: 'CERT-2' }), false);
  assert.equal(canPrintDocument({ kind: 'course-certificate', requestedCode: 'CERT-1', verifiedCode: null }), false);
  assert.equal(canPrintDocument({ kind: 'course-certificate', requestedCode: ' ', verifiedCode: ' ' }), false);
});

test('teacher appreciation prints only with student, school, and teacher names', () => {
  assert.equal(canPrintDocument({ kind: 'teacher-appreciation', studentName: 'طالب', schoolName: 'مدرسة', teacherName: 'معلم' }), true);
  assert.equal(canPrintDocument({ kind: 'teacher-appreciation', studentName: '', schoolName: 'مدرسة', teacherName: 'معلم' }), false);
  assert.equal(canPrintDocument({ kind: 'teacher-appreciation', studentName: 'طالب', schoolName: ' ', teacherName: 'معلم' }), false);
  assert.equal(canPrintDocument({ kind: 'teacher-appreciation', studentName: 'طالب', schoolName: 'مدرسة' }), false);
});

const sheet = {
  assessmentId: 'draft-a', schoolId: 'school-a', revision: 7, assessmentVersion: 2,
  questions: [{ id: 'q1', version: 3, options: [{ index: 0 }, { index: 1 }] }],
};
const draft = { id: 'draft-a', revision: 7, currentVersion: 2 };

test('teacher worksheet prints only for the same draft, school, revision, and version', () => {
  assert.equal(canPrintDocument({ kind: 'teacher-worksheet', sheet, draft, schoolId: 'school-a', answerKey: false }), true);
  assert.equal(canPrintDocument({ kind: 'teacher-worksheet', sheet, draft, schoolId: 'school-b', answerKey: false }), false);
  assert.equal(canPrintDocument({ kind: 'teacher-worksheet', sheet, draft: { ...draft, revision: 8 }, schoolId: 'school-a', answerKey: false }), false);
  assert.equal(canPrintDocument({ kind: 'teacher-worksheet', sheet: { ...sheet, questions: [] }, draft, schoolId: 'school-a', answerKey: false }), false);
});

test('worksheet and answer key never mix: key view needs a complete matching key and no description', () => {
  const keyed = { ...sheet, answerKey: [{ questionId: 'q1', questionVersion: 3, correctOptionIndex: 1 }] };
  assert.equal(canPrintDocument({ kind: 'teacher-worksheet', sheet: keyed, draft, schoolId: 'school-a', answerKey: true }), true);
  // A student sheet carrying a key, and a key view carrying the description, both fail closed.
  assert.equal(canPrintDocument({ kind: 'teacher-worksheet', sheet: keyed, draft, schoolId: 'school-a', answerKey: false }), false);
  assert.equal(canPrintDocument({ kind: 'teacher-worksheet', sheet: { ...keyed, description: 'تعليمات' }, draft, schoolId: 'school-a', answerKey: true }), false);
  assert.equal(canPrintDocument({
    kind: 'teacher-worksheet', draft, schoolId: 'school-a', answerKey: true,
    sheet: { ...sheet, answerKey: [{ questionId: 'q1', questionVersion: 2, correctOptionIndex: 1 }] },
  }), false);
  assert.equal(canPrintDocument({
    kind: 'teacher-worksheet', draft, schoolId: 'school-a', answerKey: true,
    sheet: { ...sheet, answerKey: [{ questionId: 'q1', questionVersion: 3, correctOptionIndex: 9 }] },
  }), false);
});
