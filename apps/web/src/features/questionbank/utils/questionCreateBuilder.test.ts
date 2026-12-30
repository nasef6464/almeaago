import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildNextQuestionCreateState,
  buildQuestionCreatePayload,
  createEmptyQuestionState,
} from './questionCreateBuilder.ts';

function baseValidState() {
  return {
    ...createEmptyQuestionState(),
    questionCode: 'Q-101',
    pathId: 'path-1',
    subjectId: 'subj-1',
    mainSkillId: 'skill-1',
    text: 'ما ناتج ٢ + ٢؟',
    options: ['3', '4', '5', '6'],
    correctOptionIndex: 1,
  };
}

test('mcq payload builds options, learnerPresentation, aiContext, voiceExplanation, and teacher ownership', () => {
  const res = buildQuestionCreatePayload({
    create: {
      ...baseValidState(),
      subSkillId: 'sub-1',
      questionNumber: '12',
      optionLabelStyle: 'latin',
      numericStyle: 'context',
      optionLabels: ['A', 'B', '', ''],
      passage: 'نص القطعة',
      aiReadableText: 'اقرأ المعادلة',
      aiSpeechText: 'اثنان زائد اثنان',
      aiVisualDescription: 'رسم بياني',
      voiceNotes: 'ركز على الإشارة',
      sectionId: 'sec-1',
      collectionIds: ['col-1'],
    },
    hasPendingMediaFile: false,
    hasUploadedMediaAsset: false,
    isAdmin: false,
    userId: 'teacher-7',
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.payload.ownerType, 'teacher');
  assert.equal(res.payload.ownerId, 'teacher-7');
  assert.equal(res.payload.sectionId, '');
  assert.equal(res.payload.collectionIds, undefined);
  assert.equal(res.payload.version.options.length, 4);
  assert.equal(res.payload.version.correctOptionIndex, 1);
  assert.deepEqual(res.payload.version.skillLinks, [
    { skillId: 'skill-1', relationType: 'main' },
    { skillId: 'sub-1', relationType: 'sub' },
  ]);
  assert.deepEqual(res.payload.version.sourceMeta, {
    learnerPresentation: {
      questionNumber: '12',
      showQuestionNumber: true,
      showOptionLabels: true,
      showOptionText: true,
      optionLabelStyle: 'latin',
      numericStyle: 'context',
      optionLabels: ['A', 'B', '', ''],
    },
    passage: 'نص القطعة',
  });
  assert.deepEqual(res.payload.version.aiContext, {
    readableText: 'اقرأ المعادلة',
    speechText: 'اثنان زائد اثنان',
    visualDescription: 'رسم بياني',
  });
  assert.deepEqual(res.payload.version.voiceExplanation, {
    notes: 'ركز على الإشارة',
  });
});

test('true_false refuses populated extra positions and accepts exactly two retained options', () => {
  const valid = buildQuestionCreatePayload({
    create: {
      ...baseValidState(),
      type: 'true_false',
      showOptionText: false,
      showOptionLabels: true,
      options: ['', '', '', ''],
      correctOptionIndex: 1,
    },
    hasPendingMediaFile: false,
    hasUploadedMediaAsset: false,
    isAdmin: true,
    userId: 'admin-1',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.payload.version.options.length, 2);
    assert.equal(valid.payload.version.correctOptionIndex, 1);
  }

  for (const showOptionText of [true,false]) {
    const invalidExtra=buildQuestionCreatePayload({
      create:{...baseValidState(),type:'true_false',showOptionText,showOptionLabels:true,options:['صح','خطأ','مشتت',''],correctOptionIndex:2},
      hasPendingMediaFile:false,hasUploadedMediaAsset:false,isAdmin:true,userId:'admin-1',
    });
    assert.equal(invalidExtra.ok,false);
    const invalidAsset=buildQuestionCreatePayload({
      create:{...baseValidState(),type:'true_false',showOptionText,showOptionLabels:true,options:['صح','خطأ','',''],optionAssetIds:['','','asset-extra',''],correctOptionIndex:1},
      hasPendingMediaFile:false,hasUploadedMediaAsset:false,isAdmin:true,userId:'admin-1',
    });
    assert.equal(invalidAsset.ok,false);
  }
  const visible=buildQuestionCreatePayload({
    create:{...baseValidState(),type:'true_false',options:['صح','خطأ','',''],correctOptionIndex:1},
    hasPendingMediaFile:false,hasUploadedMediaAsset:false,isAdmin:true,userId:'admin-1',
  });
  assert.equal(visible.ok,true);
  if(visible.ok){assert.equal(visible.payload.version.options.length,2);assert.equal(visible.payload.version.correctOptionIndex,1);}
  const extraLabel=buildQuestionCreatePayload({
    create:{...baseValidState(),type:'true_false',options:['صح','خطأ','',''],optionLabels:['','','C',''],correctOptionIndex:1},
    hasPendingMediaFile:false,hasUploadedMediaAsset:false,isAdmin:true,userId:'admin-1',
  });
  assert.equal(extraLabel.ok,false);

  const invalid = buildQuestionCreatePayload({
    create: {
      ...baseValidState(),
      type: 'true_false',
      showOptionText: false,
      showOptionLabels: true,
      correctOptionIndex: 2,
    },
    hasPendingMediaFile: false,
    hasUploadedMediaAsset: false,
    isAdmin: true,
    userId: 'admin-1',
  });
  assert.equal(invalid.ok, false);
});

test('essay payload clears options and sets correctOptionIndex to null', () => {
  const res = buildQuestionCreatePayload({
    create: {
      ...baseValidState(),
      type: 'essay',
      options: ['', '', '', ''],
      correctOptionIndex: 0,
    },
    hasPendingMediaFile: false,
    hasUploadedMediaAsset: false,
    isAdmin: true,
    userId: 'admin-1',
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.deepEqual(res.payload.version.options, []);
  assert.equal(res.payload.version.correctOptionIndex, null);
});

test('fresh manual authoring rejects combined images; legacy display/import is separate', () => {
  const res = buildQuestionCreatePayload({
    create: { ...baseValidState(), optionsEmbeddedInImage: true },
    hasPendingMediaFile: false, hasUploadedMediaAsset: false, isAdmin: true, userId: 'admin-1',
  });
  assert.equal(res.ok, false);
});

test('buildNextQuestionCreateState resets cleanly or keeps scope/media/passage according to flags', () => {
  const prev = {
    ...baseValidState(),
    sectionId: 'sec-1',
    collectionIds: ['col-1'],
    difficulty: 'Hard',
    examType: 'قدرات',
    source: 'archive',
    imageAssetId: 'asset-9',
    imageAlt: 'رسمة',
    optionsEmbeddedInImage: true,
    passage: 'قطعة طويلة',
    showPassage: true,
    mathDirection: 'rtl' as const,
  };

  const fullReset = buildNextQuestionCreateState(prev, false, false);
  assert.equal(fullReset.questionCode, '');
  assert.equal(fullReset.pathId, '');
  assert.equal(fullReset.imageAssetId, '');
  assert.equal(fullReset.passage, '');

  const keepScopeOnly = buildNextQuestionCreateState(prev, true, false);
  assert.match(keepScopeOnly.questionCode, /^Q-[A-Z0-9]+$/);
  assert.equal(keepScopeOnly.pathId, 'path-1');
  assert.equal(keepScopeOnly.mainSkillId, 'skill-1');
  assert.equal(keepScopeOnly.imageAssetId, '');
  assert.equal(keepScopeOnly.passage, '');
  assert.equal(keepScopeOnly.mathDirection, 'rtl');
  assert.equal(fullReset.mathDirection, undefined);

  const keepMedia = buildNextQuestionCreateState(prev, true, true);
  assert.equal(keepMedia.pathId, 'path-1');
  assert.equal(keepMedia.imageAssetId, 'asset-9');
  assert.equal(keepMedia.optionsEmbeddedInImage, true);
  assert.equal(keepMedia.passage, 'قطعة طويلة');
  assert.equal(keepMedia.showPassage, true);
});

test('manual creation preserves individual choice artwork and correct index in version one', () => {
  const create = { ...baseValidState(), options: ['', '4', '', '6'], optionAssetIds: ['asset-a', '', 'asset-c', ''], correctOptionIndex: 2 };
  const result = buildQuestionCreatePayload({ create, hasPendingMediaFile: false, hasUploadedMediaAsset: false, isAdmin: true, userId: '' });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.payload.version.options, [{text:'', assetId:'asset-a'}, {text:'4', assetId:''}, {text:'', assetId:'asset-c'}, {text:'6', assetId:''}]);
  assert.equal(result.payload.version.correctOptionIndex, 2);
  assert.deepEqual(buildNextQuestionCreateState(create, true, true).optionAssetIds, ['', '', '', '']);
});
