import type { QuestionCreateWrite } from '../api/questionbank-client';
import type { QuestionCreateState } from '../questionCreate';

/** Binary items may not silently discard populated MCQ positions after switching type. */
export function hasTrueFalseExtraOptions(create: QuestionCreateState): boolean {
  return create.type === 'true_false' && [create.options, create.optionAssetIds, create.optionLabels]
    .some(values => values.slice(2).some(value => value?.trim()));
}

export function createEmptyQuestionState(): QuestionCreateState {
  return {
    questionCode: '',
    sectionId: '',
    collectionIds: [],
    pathId: '',
    subjectId: '',
    type: 'mcq',
    text: '',
    difficulty: 'Medium',
    examType: '',
    source: 'manual',
    explanation: '',
    hint: '',
    solvingStrategy: '',
    videoUrl: '',
    imageAssetId: '',
    imageAlt: '',
    optionsEmbeddedInImage: false,
    questionNumber: '',
    showQuestionNumber: true,
    showOptionLabels: true,
    showOptionText: true,
    optionLabelStyle: 'arabic',
    optionLabels: ['', '', '', ''],
    passage: '',
    showPassage: false,
    showAiContext: false,
    showVoiceExplanation: false,
    aiReadableText: '',
    aiSpeechText: '',
    aiVisualDescription: '',
    voiceNotes: '',
    mainSkillId: '',
    subSkillId: '',
    correctOptionIndex: 0,
    options: ['', '', '', ''],
    optionAssetIds: ['', '', '', ''],
  };
}

export type QuestionCreateBuildResult =
  | { ok: true; payload: QuestionCreateWrite }
  | { ok: false; error: string };

export function buildQuestionCreatePayload(params: {
  create: QuestionCreateState;
  hasPendingMediaFile: boolean;
  hasUploadedMediaAsset: boolean;
  isAdmin: boolean;
  userId: string;
}): QuestionCreateBuildResult {
  const { create, hasPendingMediaFile, hasUploadedMediaAsset, isAdmin, userId } = params;

  if (hasPendingMediaFile && !hasUploadedMediaAsset) {
    return { ok: false, error: 'أكمل التحقق من صورة السؤال قبل الحفظ.' };
  }
  if (!create.questionCode.trim() || !create.pathId || !create.subjectId || !create.mainSkillId) {
    return { ok: false, error: 'الكود والمسار والمادة والمهارة الرئيسية مطلوبة.' };
  }

  if (create.optionsEmbeddedInImage) return { ok: false, error: 'أنشئ السؤال بصورة رأس منفصلة وخيارات مستقلة؛ الصور المجمعة القديمة تظل قابلة للعرض.' };

  if (hasTrueFalseExtraOptions(create)) {
    return { ok: false, error: 'سؤال الصح والخطأ يقبل خيارين فقط. احذف نصوص وصور ورموز الخيارات الزائدة أو اختر نوع اختيار من متعدد.' };
  }
  if (create.type === 'true_false' && create.correctOptionIndex !== 0 && create.correctOptionIndex !== 1) {
    return { ok: false, error: 'اختر الإجابة الصحيحة من الخيار الأول أو الثاني.' };
  }

  const optionRows = create.options
    .map((text, index) => ({ text: text.trim(), index, assetId: create.optionAssetIds?.[index] ?? '' }))
    .filter((row) => row.text || row.assetId);
  const imageOptionTexts = create.options
    .slice(0, create.type === 'true_false' ? 2 : create.options.length)
    .map((text) => text.trim());
  const retainOptionPositions =
    create.optionsEmbeddedInImage || (!create.showOptionText && create.showOptionLabels);

  const options =
    create.type === 'essay'
      ? []
      : retainOptionPositions
        ? imageOptionTexts.map((text, index) => ({ text, assetId: create.optionAssetIds?.[index] ?? '' }))
        : optionRows.map(({ text, assetId }) => ({ text, assetId }));

  if (create.type === 'true_false' && options.length !== 2) {
    return { ok: false, error: 'سؤال الصح والخطأ يتطلب خيارين فقط.' };
  }
  if (create.type !== 'essay' && options.length < 2) {
    return { ok: false, error: 'يلزم خياران على الأقل.' };
  }

  const correctOptionIndex =
    create.type === 'essay'
      ? null
      : retainOptionPositions
        ? create.correctOptionIndex
        : optionRows.findIndex((row) => row.index === create.correctOptionIndex);

  if (
    correctOptionIndex === -1 ||
    (retainOptionPositions &&
      correctOptionIndex !== null &&
      correctOptionIndex >= imageOptionTexts.length)
  ) {
    return { ok: false, error: 'يرجى اختيار إجابة صحيحة من الاختيارات الموجودة.' };
  }

  if (!create.showOptionLabels && !create.showOptionText) {
    return { ok: false, error: 'أظهر رمز الخيار أو نصه حتى يستطيع الطالب اختيار الإجابة.' };
  }
  if (
    !create.showOptionLabels &&
    create.optionsEmbeddedInImage &&
    imageOptionTexts.some((text) => !text)
  ) {
    return {
      ok: false,
      error: 'أظهر رموز الخيارات أو اكتب نصاً لكل خيار حتى يستطيع الطالب التمييز بينها.',
    };
  }

  const skillLinks = [
    { skillId: create.mainSkillId, relationType: 'main' as const },
    ...(create.subSkillId ? [{ skillId: create.subSkillId, relationType: 'sub' as const }] : []),
  ];

  const sourceMeta: Record<string, unknown> = create.generatedProvenance ? { generatedBy:create.generatedProvenance.provider, model:create.generatedProvenance.model } : {};
  const selectedLabels = retainOptionPositions
    ? create.optionLabels.slice(0, imageOptionTexts.length)
    : optionRows.map((row) => create.optionLabels[row.index]);
  sourceMeta.learnerPresentation = {
    ...(create.questionNumber.trim() ? { questionNumber: create.questionNumber.trim() } : {}),
    showQuestionNumber: create.showQuestionNumber,
    showOptionLabels: create.showOptionLabels,
    showOptionText: create.showOptionText,
    optionLabelStyle: create.optionLabelStyle,
    ...(create.mathDirection ? { mathDirection: create.mathDirection } : {}),
    numericStyle: create.numericStyle ?? 'context',
    ...(selectedLabels.some((label) => label.trim())
      ? { optionLabels: selectedLabels.map((label) => label.trim()) }
      : {}),
  };
  if (create.passage.trim()) {
    sourceMeta.passage = create.passage.trim();
  }

  const aiContext: Record<string, unknown> = create.generatedProvenance ? { skills:create.generatedProvenance.skills } : {};
  if (create.aiReadableText.trim()) aiContext.readableText = create.aiReadableText.trim();
  if (create.aiSpeechText.trim()) aiContext.speechText = create.aiSpeechText.trim();
  if (create.aiVisualDescription.trim()) aiContext.visualDescription = create.aiVisualDescription.trim();
  if (create.optionsEmbeddedInImage && imageOptionTexts.every(Boolean)) {
    aiContext.optionTexts = imageOptionTexts;
  }

  const voiceExplanation: Record<string, unknown> = {};
  if (create.voiceNotes.trim()) voiceExplanation.notes = create.voiceNotes.trim();

  return {
    ok: true,
    payload: {
      questionCode: create.questionCode.trim(),
      sectionId: isAdmin ? create.sectionId : '',
      collectionIds: isAdmin ? create.collectionIds : undefined,
      ownerType: isAdmin ? 'platform' : 'teacher',
      ownerId: isAdmin ? '' : userId,
      assignedTeacherId: isAdmin ? '' : userId,
      version: {
        pathId: create.pathId,
        subjectId: create.subjectId,
        type: create.type,
        text: create.text.trim(),
        imageAssetId: create.imageAssetId,
        imageAlt: create.imageAlt.trim(),
        optionsEmbeddedInImage: create.optionsEmbeddedInImage,
        correctOptionIndex,
        explanation: create.explanation.trim(),
        hint: create.hint.trim(),
        solvingStrategy: create.solvingStrategy.trim(),
        videoUrl: create.videoUrl.trim(),
        sourceMeta,
        aiContext,
        voiceExplanation,
        difficulty: create.difficulty,
        examType: create.examType.trim(),
        source: create.source.trim(),
        year: null,
        revisionNote: '',
        options,
        skillLinks,
      },
    },
  };
}

export function buildNextQuestionCreateState(
  prev: QuestionCreateState,
  keepOpen: boolean,
  keepMediaAndPassage: boolean,
): QuestionCreateState {
  const retainMedia = keepOpen && keepMediaAndPassage;
  return {
    questionCode: keepOpen ? `Q-${Math.random().toString(36).substring(2, 7).toUpperCase()}` : '',
    sectionId: keepOpen ? prev.sectionId : '',
    collectionIds: keepOpen ? prev.collectionIds : [],
    pathId: keepOpen ? prev.pathId : '',
    subjectId: keepOpen ? prev.subjectId : '',
    type: keepOpen ? prev.type : 'mcq',
    text: '',
    difficulty: keepOpen ? prev.difficulty : 'Medium',
    examType: keepOpen ? prev.examType : '',
    source: keepOpen ? prev.source : 'manual',
    explanation: '',
    hint: '',
    solvingStrategy: '',
    videoUrl: '',
    imageAssetId: retainMedia ? prev.imageAssetId : '',
    imageAlt: retainMedia ? prev.imageAlt : '',
    optionsEmbeddedInImage: retainMedia ? prev.optionsEmbeddedInImage : false,
    questionNumber: '',
    showQuestionNumber: keepOpen ? prev.showQuestionNumber : true,
    showOptionLabels: keepOpen ? prev.showOptionLabels : true,
    showOptionText: keepOpen ? prev.showOptionText : true,
    optionLabelStyle: keepOpen ? prev.optionLabelStyle : 'arabic',
    ...(keepOpen && prev.mathDirection ? { mathDirection: prev.mathDirection } : {}),
    ...(keepOpen && prev.numericStyle ? { numericStyle: prev.numericStyle } : {}),
    optionLabels: ['', '', '', ''],
    passage: retainMedia ? prev.passage : '',
    showPassage: retainMedia ? prev.showPassage : false,
    showAiContext: false,
    showVoiceExplanation: false,
    aiReadableText: '',
    aiSpeechText: '',
    aiVisualDescription: '',
    voiceNotes: '',
    mainSkillId: keepOpen ? prev.mainSkillId : '',
    subSkillId: keepOpen ? prev.subSkillId : '',
    correctOptionIndex: 0,
    options: ['', '', '', ''],
    optionAssetIds: ['', '', '', ''],
  };
}
