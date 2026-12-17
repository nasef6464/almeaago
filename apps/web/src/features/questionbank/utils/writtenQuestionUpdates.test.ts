import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWrittenQuestionVersion,
  figureStem,
  isWrittenQuestionAlreadyUpdated,
  parseWrittenQuestionUpdates,
} from './writtenQuestionUpdates.ts';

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
  assert.deepEqual((version.sourceMeta as any).learnerPresentation.optionLabels, ['A', 'B', 'C', 'D']);
  assert.equal((version.sourceMeta as any).documentCode, 'COL26');
  assert.equal((version.sourceMeta as any).writtenUpdate.questionNumber, 3);
  assert.equal((version.sourceMeta as any).writtenUpdate.figureSha256, 'abc123');
});

test('written update parser rejects empty aiContext, unknown ai fields and bad difficulty', () => {
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, aiContext: {} }]), ['q03.png']).errors.join(' '), /الذكاء/);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, aiContext: { ...item.aiContext, correctAnswer: 'B' } }]), ['q03.png']).errors.join(' '), /غير معروفة/);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, difficulty: 'impossible' }]), ['q03.png']).errors.join(' '), /صعوبة/);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, section: 0 }]), ['q03.png']).errors.join(' '), /قسم/);
});

test('written update parses a missing year separately from an explicit clear', () => {
  const { year, ...withoutYear } = item;
  const parsed = parseWrittenQuestionUpdates(JSON.stringify([item, {
    ...withoutYear, existingQuestionCode: 'Q-INHERIT',
  }, {
    ...withoutYear, existingQuestionCode: 'Q-CLEAR', year: null,
  }]), ['q03.png']);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.items.map((entry) => entry.year), [year, undefined, null]);
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([{ ...item, year: 1899 }]), ['q03.png']).errors.join(' '), /سنة/);
});

test('written update shares set, clear and inherit semantics between writes and idempotency checks', () => {
  const { year, ...withoutYear } = item;
  const clearYear = { ...withoutYear, year: null };
  const base = {
    pathId: 'path-1', subjectId: 'subject-1', skillLinks: [],
    version: { source: '', examType: '', videoUrl: '', voiceExplanation: {}, sourceMeta: {}, year: 2026 },
  };
  const oldWrite = buildWrittenQuestionVersion(withoutYear, base, 'asset-1', 'source-sha', 'asset-sha');
  const current = {
    workflowStatus: 'approved', version: oldWrite,
    options: oldWrite.options.map((option, index) => ({ ...option, index })),
  };
  const isCurrent = (update: typeof item | typeof withoutYear | typeof clearYear, currentYear: number | null) =>
    isWrittenQuestionAlreadyUpdated(update, { ...current, version: { ...current.version, year: currentYear } }, 'source-sha', 'asset-sha');

  assert.equal(oldWrite.year, 2026);
  assert.equal(isCurrent(withoutYear, 2026), true);
  assert.equal(isCurrent(withoutYear, null), true);

  const clearWrite = buildWrittenQuestionVersion(clearYear, base, 'asset-1');
  assert.equal(JSON.parse(JSON.stringify(clearWrite)).year, null);
  assert.equal(isCurrent(clearYear, 2026), false);
  assert.equal(isCurrent(clearYear, null), true);

  assert.equal(buildWrittenQuestionVersion(item, base, 'asset-1').year, year);
  assert.equal(isCurrent(item, null), false);
  assert.equal(isCurrent(item, year), true);
});
