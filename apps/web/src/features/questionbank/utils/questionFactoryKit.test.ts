import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuestionFactoryKit, questionCodePrefix, questionFactoryKitFilename } from './questionFactoryKit.ts';

const path = { id: 'path-1', code: 'TAH', name: 'التحصيلي' };
const subject = { id: 'subject-1', pathId: 'path-1', code: 'MTH', name: 'الرياضيات' };

test('question code prefix derives from path and subject codes', () => {
  assert.equal(questionCodePrefix('tah', 'mth'), 'TAH-MTH');
  assert.equal(questionCodePrefix('', ''), 'QDR-QNT');
  assert.equal(questionFactoryKitFilename('tah', 'mth'), 'almeaa-question-factory-tah-mth.json');
});

test('question factory kit exports real scope, skills, collections and a template', () => {
  const kit = buildQuestionFactoryKit({
    path, subject, generatedAt: '2026-12-20T00:00:00.000Z',
    presentationDefault: { optionLabelStyle: 'latin', mathDirection: 'ltr' },
    skills: [
      { id: 'skill-2', subjectId: 'subject-1', code: 'PHY', name: 'الفيزياء', kind: 'main', sortOrder: 2 },
      { id: 'skill-1', subjectId: 'subject-1', code: 'ALG', name: 'الجبر', kind: 'main', sortOrder: 1 },
      { id: 'other-skill', subjectId: 'other', code: 'X', name: 'آخر', kind: 'main', sortOrder: 0 },
    ],
    collections: [
      { id: 'c1', pathId: 'path-1', subjectId: 'subject-1', name: 'أساسي', description: 'وصف', color: 'blue', showPractice: true, showSkills: false, showExams: false, showMocks: false, sortOrder: 2 },
      { id: 'c2', pathId: 'path-1', subjectId: 'subject-1', name: 'مؤرشف', color: 'blue', showPractice: true, showSkills: false, showExams: false, showMocks: false, isArchived: true },
    ],
  });
  assert.equal(kit.scope.pathId, 'path-1');
  assert.equal(kit.scope.subjectCode, 'MTH');
  assert.equal(kit.codePrefix, 'TAH-MTH');
  assert.deepEqual(kit.skills.map((s) => s.id), ['skill-1', 'skill-2']);
  assert.deepEqual(kit.collections.map((c) => c.id), ['c1']);
  assert.deepEqual(kit.presentationDefault, { optionLabelStyle: 'latin', mathDirection: 'ltr' });
  assert.equal(kit.itemTemplate.version.pathId, 'path-1');
  assert.equal(kit.itemTemplate.version.skillLinks[0].skillId, 'skill-1');
  assert.match(kit.questionCodeTemplate, /^TAH-MTH-/);
  assert.ok(kit.sourceContract.rules.some((rule) => rule.includes('imageHash')));
  assert.equal(kit.generatedAt, '2026-12-20T00:00:00.000Z');
});

test('kit builder refuses incomplete scope', () => {
  assert.throws(() => buildQuestionFactoryKit({ path, subject: { ...subject, pathId: 'other' } }), /اختر المسار والمادة/);
});
