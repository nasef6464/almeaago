import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWrittenQuestionCreateVersion,
  buildWrittenQuestionVersion,
  figureStem,
  isWrittenQuestionAlreadyUpdated,
  parseWrittenQuestionUpdates,
} from './writtenQuestionUpdates.ts';

type WrittenSourceMeta = {
  documentCode?: string;
  learnerPresentation: { optionLabels: string[] };
  writtenUpdate: { questionNumber: number; figureSha256: string };
};

const readWrittenSourceMeta = (sourceMeta: Record<string, unknown>): WrittenSourceMeta =>
  sourceMeta as WrittenSourceMeta;

const item = {
  existingQuestionCode: 'Q-OLD-03', number: 3, section: 1, stars: 3, year: 2024, page: 5,
  tagArabic: 'الأنماط', text: 'أوجد الشكل التالي.', options: ['مثلث', 'سداسي', 'سباعي', 'مربع'],
  correctIndex: 1, explanation: 'يزيد عدد الأضلاع واحدًا.', hint: 'عد الأضلاع.',
  solvingStrategy: 'حوّل الشكل إلى عدد.', difficulty: 'easy',
  aiContext: { readableText: 'أوجد الشكل التالي.', speechText: 'أوجد الشكل التالي.', visualDescription: 'نمط أشكال', optionTexts: ['مثلث', 'سداسي', 'سباعي', 'مربع'], mathExpressions: [], concepts: ['الأنماط'], requiredData: ['عدد الأضلاع'] },
  figure: { file: 'figures/q03.svg', alt: 'نمط أشكال', description: 'مثلث ثم مربع ثم خماسي' },
  correctionNote: '',
};

test('written update parser accepts the lesson format and matches PNG to SVG stem', () => {
  const parsed = parseWrittenQuestionUpdates(JSON.stringify([item]), ['q03.png']);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.items[0].existingQuestionCode, 'Q-OLD-03');
  assert.equal(figureStem('figures/q03.svg'), 'q03');
  assert.equal(figureStem('Q03.PNG'), 'q03');
});

test('written update parser rejects duplicates, bad answers, missing figures and oversized batches', () => {
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([item, item]), ['q03.png']).errors.join(' '), /مكرر/);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, correctIndex: 4 }]), ['q03.png']).errors.join(' '), /الإجابة/);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([item]), []).errors.join(' '), /رسم/);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify(Array.from({ length: 101 }, (_, i) => ({ ...item, existingQuestionCode: `Q-${i}`, figure: null }))), []).errors.join(' '), /100/);
  assert.match(parseWrittenQuestionUpdates('{bad', []).errors.join(' '), /JSON/);
});

test('already updated detection requires approved exact written content and figure state', () => {
  const current = {
    workflowStatus: 'approved', version: {
      type: 'mcq', text: item.text, correctOptionIndex: 1, explanation: item.explanation, hint: item.hint,
      solvingStrategy: item.solvingStrategy, optionsEmbeddedInImage: false, imageAssetId: 'asset-1', imageAlt: item.figure.alt,
      aiContext: item.aiContext, difficulty: item.difficulty, year: item.year, revisionNote: 'تحديث مكتوب للسؤال 3 من ملف تحديثات الأسئلة.',
      sourceMeta: {
        writtenUpdate: { questionNumber: 3, section: 1, stars: 3, page: 5, tagArabic: item.tagArabic, figureDescription: item.figure.description, figureFileStem: 'q03', figureSha256: 'abc123', figureAssetSha256: 'asset-sha', correctionNote: '' },
        learnerPresentation: { questionNumber: '3', showQuestionNumber: true, showOptionLabels: true, optionLabelStyle: 'latin', optionLabels: ['A', 'B', 'C', 'D'], showOptionText: true },
      },
    },
    options: item.options.map((text, index) => ({ index, text, assetId: '' })),
  };
  assert.equal(isWrittenQuestionAlreadyUpdated(item, current, 'abc123', 'asset-sha'), true);
  assert.equal(isWrittenQuestionAlreadyUpdated(item, current, 'different', 'asset-sha'), false);
  assert.equal(isWrittenQuestionAlreadyUpdated({ ...item, aiContext: { ...item.aiContext, readableText: 'مختلف' } }, current, 'abc123', 'asset-sha'), false);
  assert.equal(isWrittenQuestionAlreadyUpdated(item, { ...current, workflowStatus: 'pending_review' }), false);
  assert.equal(isWrittenQuestionAlreadyUpdated(item, { ...current, version: { ...current.version, imageAssetId: '' } }), false);
});

test('version builder preserves taxonomy and source while forcing written A-D presentation', () => {
  const current = {
    pathId: 'path-1', subjectId: 'subject-1', skillLinks: [{ skillId: 'main-1', relationType: 'main' }],
    version: { source: 'كتاب تجميعات يلو', examType: 'tahsili', videoUrl: 'https://example.test/v', voiceExplanation: { text: 'صوت' }, sourceMeta: { documentCode: 'COL26' }, year: 2020 },
  };
  const version = buildWrittenQuestionVersion(item, current, 'asset-new', 'abc123', 'asset-sha');
  assert.equal(version.pathId, 'path-1');
  assert.equal(version.subjectId, 'subject-1');
  assert.deepEqual(version.skillLinks, current.skillLinks);
  assert.equal(version.source, 'كتاب تجميعات يلو');
  assert.equal(version.optionsEmbeddedInImage, false);
  assert.equal(version.imageAssetId, 'asset-new');
  const sourceMeta = readWrittenSourceMeta(version.sourceMeta);
  assert.deepEqual(sourceMeta.learnerPresentation.optionLabels, ['A', 'B', 'C', 'D']);
  assert.equal(sourceMeta.documentCode, 'COL26');
  assert.equal(sourceMeta.writtenUpdate.questionNumber, 3);
  assert.equal(sourceMeta.writtenUpdate.figureSha256, 'abc123');
});

test('written update parser rejects empty aiContext, unknown ai fields and bad difficulty', () => {
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, aiContext: {} }]), ['q03.png']).errors.join(' '), /الذكاء/);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, aiContext: { ...item.aiContext, correctAnswer: 'B' } }]), ['q03.png']).errors.join(' '), /غير معروفة/);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, difficulty: 'impossible' }]), ['q03.png']).errors.join(' '), /صعوبة/);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, section: 0 }]), ['q03.png']).errors.join(' '), /قسم/);
});

test('create version builder uses chosen taxonomy and written presentation for a missing code', () => {
  const version = buildWrittenQuestionCreateVersion(item, {
    pathId: 'path-tahsili', subjectId: 'subject-math',
    skillLinks: [{ skillId: 'main-19', relationType: 'main' }, { skillId: 'sub-19', relationType: 'sub' }],
  }, 'asset-new', 'abc123', 'asset-sha');
  assert.equal(version.pathId, 'path-tahsili');
  assert.equal(version.subjectId, 'subject-math');
  assert.deepEqual(version.skillLinks, [{ skillId: 'main-19', relationType: 'main' }, { skillId: 'sub-19', relationType: 'sub' }]);
  assert.equal(version.type, 'mcq');
  assert.equal(version.imageAssetId, 'asset-new');
  assert.equal(version.year, item.year);
  const createdSourceMeta = readWrittenSourceMeta(version.sourceMeta);
  assert.deepEqual(createdSourceMeta.learnerPresentation.optionLabels, ['A', 'B', 'C', 'D']);
  assert.equal(createdSourceMeta.writtenUpdate.questionNumber, 3);
});
