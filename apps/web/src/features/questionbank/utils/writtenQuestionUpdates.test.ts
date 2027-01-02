import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWrittenQuestionCreateVersion,
  buildWrittenQuestionVersion,
  figureStem,
  isWrittenQuestionAlreadyUpdated,
  parseWrittenQuestionUpdates, writtenGuide,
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

test('written guide requires a version and separates the instructions from the result',()=>{
  const guide=writtenGuide([{existingQuestionCode:item.existingQuestionCode,expectedVersion:3}]);
  const parse=(value:unknown)=>parseWrittenQuestionUpdates(JSON.stringify(value),['q03.png']);
  assert.match(parse(guide).errors[0],/resultTemplate/);
  const row={...guide.resultTemplate[0],...item};
  assert.equal(parse([row]).items[0]?.expectedVersion,3);
  for(const version of [null,0,1.5,'3'])assert.equal(parse([{...row,expectedVersion:version}]).items.length,0);
});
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

test('version builder preserves taxonomy, source and existing learner presentation', () => {
  const preservedPresentation = {
    questionNumber: '٣', showQuestionNumber: false, showOptionLabels: false, showOptionText: false,
    optionLabelStyle: 'arabic', optionLabels: ['واحد', 'اثنان', 'ثلاثة', 'أربعة'], mathDirection: 'rtl',
  };
  const current = {
    pathId: 'path-1', subjectId: 'subject-1', skillLinks: [{ skillId: 'main-1', relationType: 'main' }],
    version: { optionsEmbeddedInImage: false, source: 'كتاب تجميعات يلو', examType: 'tahsili', videoUrl: 'https://example.test/v', voiceExplanation: { text: 'صوت' }, sourceMeta: { documentCode: 'COL26', learnerPresentation: preservedPresentation }, year: 2020 },
  };
  const version = buildWrittenQuestionVersion(item, current, 'asset-new', 'abc123', 'asset-sha');
  assert.equal(version.pathId, 'path-1');
  assert.equal(version.subjectId, 'subject-1');
  assert.deepEqual(version.skillLinks, current.skillLinks);
  assert.equal(version.source, 'كتاب تجميعات يلو');
  assert.equal(version.optionsEmbeddedInImage, false);
  assert.equal(version.imageAssetId, 'asset-new');
  const sourceMeta = readWrittenSourceMeta(version.sourceMeta);
  assert.deepEqual(sourceMeta.learnerPresentation, preservedPresentation);
  assert.equal(sourceMeta.documentCode, 'COL26');
  assert.equal(sourceMeta.writtenUpdate.questionNumber, 3);
  assert.equal(sourceMeta.writtenUpdate.figureSha256, 'abc123');
  assert.equal(isWrittenQuestionAlreadyUpdated(item, {
    workflowStatus: 'approved', version,
    options: version.options.map((option, index) => ({ ...option, index })),
  }, 'abc123', 'asset-sha'), true);
});

test('written bulk update converts combined scan flags and preserves source provenance', () => {
  const legacy = { pathId: 'path-1', subjectId: 'subject-1', skillLinks: [], version: {
    optionsEmbeddedInImage: true, source: 'كتاب', examType: 'qudrat', videoUrl: '', voiceExplanation: {}, year: 2026,
    sourceMeta: { documentCode: 'COL26', learnerPresentation: { questionNumber: '٣', showOptionText: false, showOptionLabels: false, mathDirection: 'rtl' } },
  } };
  const version = buildWrittenQuestionVersion({ ...item, mathDirection: 'ltr' }, legacy, 'asset-new', 'abc123', 'asset-sha');
  assert.equal(version.optionsEmbeddedInImage, false);
  assert.deepEqual(version.sourceMeta.learnerPresentation, { questionNumber: '٣', showOptionText: true, showOptionLabels: true, mathDirection: 'ltr' });
  assert.equal(version.sourceMeta.documentCode, 'COL26');
  assert.equal(legacy.version.sourceMeta.learnerPresentation.showOptionText, false);
  const noPresentation = buildWrittenQuestionVersion(item, { ...legacy, version: { ...legacy.version, sourceMeta: { documentCode: 'COL26' } } }, 'asset-new');
  assert.deepEqual(noPresentation.sourceMeta.learnerPresentation, { showOptionText: true, showOptionLabels: true });
  assert.throws(() => buildWrittenQuestionVersion(item, { ...legacy, version: { ...legacy.version, sourceMeta: 'legacy text' } }, 'asset-new'), /تعذر تحويل إعدادات العرض/);
});

test('version builder does not add a forced Latin presentation when an old question had none', () => {
  const current = {
    pathId: 'path-1', subjectId: 'subject-1', skillLinks: [],
    version: { optionsEmbeddedInImage: false, source: 'كتاب', examType: '', videoUrl: '', voiceExplanation: {}, sourceMeta: { documentCode: 'COL26' }, year: 2020 },
  };
  const version = buildWrittenQuestionVersion(item, current, 'asset-new', 'abc123', 'asset-sha');
  const sourceMeta = readWrittenSourceMeta(version.sourceMeta);
  assert.equal('learnerPresentation' in sourceMeta, false);
  assert.equal(sourceMeta.documentCode, 'COL26');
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
    presentationDefault: { optionLabelStyle: 'latin', mathDirection: 'ltr' },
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
    version: { optionsEmbeddedInImage: false, source: '', examType: '', videoUrl: '', voiceExplanation: {}, sourceMeta: {}, year: 2026 },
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

test('create version builder keeps an explicit year and maps missing or null year to no year', () => {
  const { year, ...withoutYear } = item;
  const classification = { pathId: 'path-tahsili', subjectId: 'subject-math', skillLinks: [] };
  assert.equal(year, 2024);
  assert.equal(buildWrittenQuestionCreateVersion(item, classification, 'asset-new').year, 2024);
  assert.equal(buildWrittenQuestionCreateVersion(withoutYear, classification, 'asset-new').year, null);
  assert.equal(buildWrittenQuestionCreateVersion({ ...withoutYear, year: null }, classification, 'asset-new').year, null);
});

test('written update accepts figure-only options with math direction and builds option assets', () => {
  const figureItem = {
    ...item, figure: null, mathDirection: 'ltr',
    options: ['A', 'B', 'C', 'D'].map((label) => ({
      text: '', mathDirection: 'ltr',
      figure: { file: `figures/q03-${label.toLowerCase()}.svg`, alt: `الشكل ${label}`, description: `رسم الاختيار ${label}` },
    })),
    aiContext: { ...item.aiContext, optionTexts: ['', '', '', ''] },
  };
  const parsed = parseWrittenQuestionUpdates(JSON.stringify([figureItem]),
    ['q03-a.png', 'q03-b.png', 'q03-c.png', 'q03-d.png']);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.items[0].options[1].text, '');
  assert.equal(parsed.items[0].options[1].figure?.file, 'figures/q03-b.svg');
  const version = buildWrittenQuestionVersion(parsed.items[0], {
    pathId: 'p', subjectId: 's', skillLinks: [],
    version: { optionsEmbeddedInImage: false, source: '', examType: '', videoUrl: '', voiceExplanation: {}, sourceMeta: {}, year: null },
  }, '', '', '', ['asset-a', 'asset-b', 'asset-c', 'asset-d'],
  ['sha-a', 'sha-b', 'sha-c', 'sha-d'], ['asha-a', 'asha-b', 'asha-c', 'asha-d']);
  assert.deepEqual(version.options.map((o) => o.assetId), ['asset-a', 'asset-b', 'asset-c', 'asset-d']);
  assert.deepEqual(version.options.map((o) => o.text), ['', '', '', '']);
});

test('written update rejects an option with neither text nor figure', () => {
  const bad = { ...item, options: ['', 'ب', 'ج', 'د'],
    aiContext: { ...item.aiContext, optionTexts: ['', 'ب', 'ج', 'د'] } };
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([bad]), ['q03.png']).errors.join(' '), /اختيار/);
});

test('written update rejects an option math direction that differs from the question', () => {
  const bad = { ...item, mathDirection: 'ltr',
    options: [{ text: 'أ', mathDirection: 'rtl' }, 'ب', 'ج', 'د'],
    aiContext: { ...item.aiContext, optionTexts: ['أ', 'ب', 'ج', 'د'] } };
  assert.match(parseWrittenQuestionUpdates(JSON.stringify([bad]), ['q03.png']).errors.join(' '), /اتجاه/);
});


test('new written presentation uses taxonomy independently of explicit math direction', () => {
  const base = { pathId: 'path', subjectId: 'subject', skillLinks: [] };
  for (const [style, mathDirection, expected] of [
    ['arabic', 'ltr', ['أ', 'ب', 'ج', 'د']],
    ['latin', 'rtl', ['A', 'B', 'C', 'D']],
  ] as const) {
    const version = buildWrittenQuestionCreateVersion({ ...item, mathDirection }, {
      ...base, presentationDefault: { optionLabelStyle: style, mathDirection: 'ltr' },
    }, 'asset-new');
    const presentation = version.sourceMeta.learnerPresentation as Record<string, unknown>;
    assert.equal(presentation.optionLabelStyle, style);
    assert.equal(presentation.mathDirection, mathDirection);
    assert.deepEqual(presentation.optionLabels, expected);
  }
});

test('written correctIndex requires an actual integer number, not coercible null, blank, boolean or string', () => {
  for (const value of [null, false, true, '', ' ', '0', 1.5, -1, 4]) {
    const parsed = parseWrittenQuestionUpdates(JSON.stringify([{ ...item, correctIndex: value }]), ['q03.png']);
    assert.match(parsed.errors.join(' '), /الإجابة/, String(value));
  }
  for (const value of [0, 1, 2, 3]) {
    const parsed = parseWrittenQuestionUpdates(JSON.stringify([{ ...item, correctIndex: value }]), ['q03.png']);
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.items[0].correctIndex, value);
  }
});

test('entry gate preserves authored math, values, descriptive text and metadata with artwork; exact copied description only warns', () => {
  const texts = ['المثلث الأكبر', '$\\operatorname{distance}(A,B)$', '5 centimeters', 'A و B'];
  const fig = (n: number) => ({ file: `figures/q03-opt-${n}.svg`, alt: `رسم ${n}`, description: n === 1 ? texts[0] : `وصف ${n}` });
  const input={...item, options:texts.map((text,i)=>({text,figure:fig(i+1)})),aiContext:{...item.aiContext,optionTexts:texts}};
  const parsed=parseWrittenQuestionUpdates(JSON.stringify([input]),['q03.png','q03-opt-1.png','q03-opt-2.png','q03-opt-3.png','q03-opt-4.png']);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.items[0].options.map(option=>option.text),texts);
  assert.equal(parsed.items[0].options[0].figure?.description,texts[0]);
  assert.equal(parsed.warnings?.length,1);
});
test('entry gate accepts a figure batch whose option texts are values and expressions', () => {
  const fig = (n: number) => ({ file: `figures/q03-opt-${n}.svg`, alt: `رسم ${n}`, description: `وصف ${n}` });
  const texts = ['5 cm', 'x', 'x=5', 'π'];
  const batch = {
    ...item,
    options: texts.map((text, i) => ({ text, figure: fig(i + 1) })),
    aiContext: { ...item.aiContext, optionTexts: texts },
  };
  const parsed = parseWrittenQuestionUpdates(
    JSON.stringify([batch]),
    ['q03.png', 'q03-opt-1.png', 'q03-opt-2.png', 'q03-opt-3.png', 'q03-opt-4.png'],
  );
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.items.length, 1);
});

test('existing written update accepts explicit classification, preserves secondaries and cannot falsely skip unchanged text',()=>{
  const main='11111111-1111-4111-8111-111111111111', sub='22222222-2222-4222-8222-222222222222';
  const requested=[{skillId:main,relationType:'main' as const},{skillId:sub,relationType:'sub' as const}];
  const parsed=parseWrittenQuestionUpdates(JSON.stringify([{...item,skillLinks:requested}]),['q03.png']);
  assert.deepEqual(parsed.items[0]?.skillLinks,requested);
  assert.ok(parseWrittenQuestionUpdates(JSON.stringify([{...item,skillLinks:[{skillId:main,relationType:'sub'}]}]),['q03.png']).errors.length);
  const previous=[{skillId:'old-main',relationType:'main' as const},{skillId:'old-sub',relationType:'sub' as const},{skillId:'secondary',relationType:'secondary' as const}];
  const current={pathId:'path-1',subjectId:'subject-1',skillLinks:previous,version:{optionsEmbeddedInImage:false,source:'كتاب',examType:'',videoUrl:'',voiceExplanation:{},sourceMeta:{},year:2024}};
  const legacy=buildWrittenQuestionVersion(item,current,'asset-new','abc123','asset-sha');
  const written=buildWrittenQuestionVersion(parsed.items[0],current,'asset-new','abc123','asset-sha');
  assert.deepEqual(written.skillLinks,[...requested,previous[2]]);
  const observed={workflowStatus:'approved',skillLinks:previous,version:legacy,options:legacy.options.map((option,index)=>({...option,index}))};
  assert.equal(isWrittenQuestionAlreadyUpdated(parsed.items[0],observed,'abc123','asset-sha'),false);
  assert.equal(isWrittenQuestionAlreadyUpdated(parsed.items[0],{...observed,skillLinks:written.skillLinks,version:written},'abc123','asset-sha'),true);
});

test('written updates count the generated revision note prefix and identify oversized notes', () => {
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  const prefixLength = bytes('تحديث مكتوب للسؤال 3. ');
  for (const size of [999, 1000, 1001]) {
    const correctionNote = 'س'.repeat(450) + 'x'.repeat(size - prefixLength - 900);
    const parsed = parseWrittenQuestionUpdates(JSON.stringify([{ ...item, correctionNote }]), ['q03.png']);
    if (size <= 1000) {
      assert.deepEqual(parsed.errors, []);
      assert.equal(parsed.items[0].correctionNote, correctionNote);
    } else {
      assert.equal(parsed.errors.length, 1);
      assert.match(parsed.errors[0], /ملاحظة التعديل.*1001.*1000.*بايت/);
    }
  }
});
