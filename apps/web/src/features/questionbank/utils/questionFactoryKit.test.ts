import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuestionFactoryKit, questionCodePrefix, questionFactoryKitFilename } from './questionFactoryKit.ts';
import type { FactoryTaxonomyScope } from './factoryContract.ts';

const scope: FactoryTaxonomyScope = {
  path: { id: 'path-1', code: 'TAH', name: 'التحصيلي' },
  subject: { id: 'subject-1', code: 'MTH', name: 'الرياضيات' },
  skills: [
    { id: 'skill-1', code: 'ALG', name: 'الجبر', description: '', kind: 'main' },
    { id: 'skill-2', code: 'PHY', name: 'الفيزياء', description: '', kind: 'main' },
  ],
};

test('question code prefix derives from path and subject codes', () => {
  assert.equal(questionCodePrefix('tah', 'mth'), 'TAH-MTH');
  assert.equal(questionCodePrefix('', ''), 'QDR-QNT');
  assert.equal(questionFactoryKitFilename('tah', 'mth'), 'almeaa-question-factory-tah-mth.json');
});

test('question factory kit v2 exports strict scoped taxonomy, snapshot and external package contract', () => {
  const kit = buildQuestionFactoryKit({
    scope,
    taxonomySnapshot: 'ALMEAA-SCOPE-TEST',
    generatedAt: '2026-12-20T00:00:00.000Z',
    presentationDefault: { optionLabelStyle: 'latin', mathDirection: 'ltr' },
    collections: [
      { id: 'c1', pathId: 'path-1', subjectId: 'subject-1', name: 'أساسي', description: 'وصف', color: 'blue', showPractice: true, showSkills: false, showExams: false, showMocks: false, sortOrder: 2 },
      { id: 'c2', pathId: 'path-1', subjectId: 'subject-1', name: 'مؤرشف', color: 'blue', showPractice: true, showSkills: false, showExams: false, showMocks: false, isArchived: true },
    ],
  });
  assert.equal(kit.schemaVersion, 'almeaa-question-factory-kit/v2');
  assert.equal(kit.scope.pathId, 'path-1');
  assert.equal(kit.scope.subjectCode, 'MTH');
  assert.equal(kit.codePrefix, 'TAH-MTH');
  assert.equal(kit.taxonomySnapshot, 'ALMEAA-SCOPE-TEST');
  assert.deepEqual(kit.skills.map((skill) => skill.id), ['skill-1', 'skill-2']);
  assert.deepEqual(kit.collections.map((collection) => collection.id), ['c1']);
  assert.deepEqual(kit.presentationDefault, { optionLabelStyle: 'latin', mathDirection: 'ltr' });
  assert.equal(kit.itemTemplate.version.pathId, 'path-1');
  assert.equal(kit.itemTemplate.version.skillLinks[0].skillId, 'skill-1');
  assert.match(kit.questionCodeTemplate, /^TAH-MTH-/);
  assert.ok(kit.sourceContract.rules.some((rule) => rule.includes('imageHash')));
  assert.equal(kit.packageContract.schemaVersion, 1);
  assert.equal(kit.packageContract.taxonomySnapshot, 'ALMEAA-SCOPE-TEST');
  assert.equal(kit.packageContract.example.skillCode, 'ALG');
  assert.equal(kit.packageContract.maxItems, 1000);
  assert.equal(kit.packageContract.batchSize, 100);
  assert.equal(kit.limits.maxItemsPerPackage, 1000);
  assert.equal(kit.generatedAt, '2026-12-20T00:00:00.000Z');
});

test('kit builder refuses incomplete scope or missing snapshot', () => {
  assert.throws(() => buildQuestionFactoryKit({ scope: { ...scope, path: { ...scope.path, code: '' } }, taxonomySnapshot: 'x' }), /اختر المسار والمادة/);
  assert.throws(() => buildQuestionFactoryKit({ scope, taxonomySnapshot: ' ' }), /بصمة/);
});

test('factory kit template for a subskill uses its main and sub links instead of a lone sub as main', () => {
 const branched = {...scope, skills:[{id:'sub',code:'SUB',name:'فرعية',description:'',kind:'sub',parentSkillId:'skill-1'},...scope.skills]};
 const kit=buildQuestionFactoryKit({scope:branched,taxonomySnapshot:'TAX-TEST'});
 assert.equal(kit.packageContract.example.skillCode,'SUB');
 assert.deepEqual(kit.itemTemplate.version.skillLinks,[{skillId:'skill-1',relationType:'main'},{skillId:'sub',relationType:'sub'}]);
});
