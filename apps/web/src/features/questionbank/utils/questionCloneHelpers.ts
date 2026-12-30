import type { NumericStyle } from '../../../shared/questionPresentation';
import type { TaxonomyFull } from '../../content/api/content-types';
import type {
  QuestionCreateWrite,
  QuestionDetail,
  QuestionSummary,
} from '../api/questionbank-client';
import type { QuestionCreateState } from '../questionCreate';

interface LearnerPresentationMeta {
  questionNumber?: string;
  showQuestionNumber?: boolean;
  showOptionLabels?: boolean;
  showOptionText?: boolean;
  optionLabelStyle?: 'arabic' | 'latin';
  optionLabels?: string[];
  numericStyle?: NumericStyle;
  mathDirection?: 'ltr'|'rtl';
}

export function buildClonedCreateState(
  q: QuestionDetail,
  row: QuestionSummary,
  prev: QuestionCreateState,
): QuestionCreateState {
  const v = q.version;
  const rawOptions = (q.options || []).map((o) => o.text || '');
  const paddedOptions = [
    rawOptions[0] || '',
    rawOptions[1] || '',
    rawOptions[2] || '',
    rawOptions[3] || '',
  ];
  const sourceMeta = v.sourceMeta as Record<string, unknown> | undefined;
  const lp = (sourceMeta?.learnerPresentation as LearnerPresentationMeta | undefined) || {};
  const passage = String(sourceMeta?.passage || '');
  const mainLink = (q.skillLinks || []).find((l) => l.relationType === 'main');
  const subLink = (q.skillLinks || []).find((l) => l.relationType === 'sub');
  const freshCode = `Q-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

  return {
    ...prev,
    questionCode: freshCode,
    sectionId: '',
    collectionIds: [],
    pathId: q.pathId || row.pathId || '',
    subjectId: q.subjectId || row.subjectId || '',
    type: v.type || row.type || 'mcq',
    text: v.text || row.text || '',
    difficulty: v.difficulty || row.difficulty || 'Medium',
    examType: v.examType || '',
    source: v.source || 'manual',
    explanation: v.explanation || '',
    hint: v.hint || '',
    solvingStrategy: v.solvingStrategy || '',
    videoUrl: v.videoUrl || '',
    imageAssetId: v.imageAssetId || '',
    imageAlt: v.imageAlt || '',
    optionsEmbeddedInImage: Boolean(v.optionsEmbeddedInImage),
    questionNumber: lp.questionNumber || '',
    showQuestionNumber: lp.showQuestionNumber ?? true,
    showOptionLabels: lp.showOptionLabels ?? true,
    showOptionText: lp.showOptionText ?? true,
    optionLabelStyle: lp.optionLabelStyle === 'latin' ? 'latin' : 'arabic',
    numericStyle: lp.numericStyle,
    mathDirection: lp.mathDirection,
    optionLabels: [
      lp.optionLabels?.[0] || '',
      lp.optionLabels?.[1] || '',
      lp.optionLabels?.[2] || '',
      lp.optionLabels?.[3] || '',
    ],
    passage,
    showPassage: Boolean(passage),
    mainSkillId: mainLink?.skillId || row.mainSkillId || '',
    subSkillId: subLink?.skillId || '',
    correctOptionIndex:
      v.correctOptionIndex != null && v.correctOptionIndex >= 0 ? v.correctOptionIndex : 0,
    options: paddedOptions,
    optionAssetIds: Array.from({ length: 4 }, (_, index) => q.options[index]?.assetId ?? ''),
  };
}

export function buildDuplicateQuestionPayload(
  q: QuestionDetail,
  row: QuestionSummary,
  taxonomy: TaxonomyFull,
): { payload: QuestionCreateWrite; links: Array<{ skillId: string; relationType: 'main' | 'sub' | 'secondary' }> } {
  const v = q.version;
  const baseCode = row.questionCode.replace(/_COPY_\d+$/i, '');
  const newCode = `${baseCode}_COPY_${Date.now().toString().slice(-4)}`;
  const baseText = v.text || row.text || 'سؤال مكرر';
  const newText = baseText.includes('(نسخة)') ? baseText : `${baseText} (نسخة)`;

  const pathId = q.pathId || row.pathId || taxonomy.paths[0]?.id || 'general';
  const subjectId = q.subjectId || row.subjectId || taxonomy.subjects[0]?.id || 'general';

  let options = (q.options || []).map((o) => ({
    text: o.text || '',
    assetId: o.assetId || '',
  }));
  if (options.length < 2 && (v.type === 'mcq' || !v.type || v.type === 'true_false')) {
    options = [
      { text: 'أ', assetId: '' },
      { text: 'ب', assetId: '' },
      { text: 'ج', assetId: '' },
      { text: 'د', assetId: '' },
    ];
  }

  const correctOptionIndex =
    v.correctOptionIndex != null && v.correctOptionIndex >= 0 && v.correctOptionIndex < options.length
      ? v.correctOptionIndex
      : 0;

  const links: Array<{ skillId: string; relationType: 'main' | 'sub' | 'secondary' }> = [];
  const sourceLinks = q.skillLinks || [];
  const existingMain = sourceLinks.find((l) => l.relationType === 'main');
  if (existingMain) {
    links.push({ skillId: existingMain.skillId, relationType: 'main' });
    for (const l of sourceLinks) {
      if (l.skillId !== existingMain.skillId) {
        links.push({ skillId: l.skillId, relationType: l.relationType || 'sub' });
      }
    }
  } else {
    const subId = sourceLinks[0]?.skillId || row.mainSkillId || row.skillIds?.[0] || '';
    const subSkill = taxonomy.skills.find((s) => s.id === subId);
    if (subSkill?.parentSkillId) {
      links.push({ skillId: subSkill.parentSkillId, relationType: 'main' });
      links.push({ skillId: subSkill.id, relationType: 'sub' });
    } else if (subSkill?.kind === 'main') {
      links.push({ skillId: subSkill.id, relationType: 'main' });
    } else {
      const subjectMain = taxonomy.skills.find(
        (s) => s.subjectId === subjectId && s.kind === 'main',
      );
      if (subjectMain) {
        links.push({ skillId: subjectMain.id, relationType: 'main' });
        if (subSkill && subSkill.parentSkillId === subjectMain.id) {
          links.push({ skillId: subSkill.id, relationType: 'sub' });
        }
      }
    }
  }

  const payload: QuestionCreateWrite = {
    questionCode: newCode,
    ownerType: 'platform',
    ownerId: '',
    assignedTeacherId: '',
    version: {
      pathId,
      subjectId,
      type: v.type || row.type || 'mcq',
      text: newText,
      imageAssetId: v.imageAssetId || '',
      imageAlt: v.imageAlt || '',
      optionsEmbeddedInImage: Boolean(v.optionsEmbeddedInImage),
      correctOptionIndex,
      explanation: v.explanation || '',
      hint: v.hint || '',
      solvingStrategy: v.solvingStrategy || '',
      videoUrl: v.videoUrl || '',
      sourceMeta: (v.sourceMeta as Record<string, unknown>) || {},
      aiContext: (v.aiContext as Record<string, unknown>) || {},
      voiceExplanation: (v.voiceExplanation as Record<string, unknown>) || {},
      difficulty: v.difficulty || row.difficulty || 'medium',
      examType: v.examType || '',
      source: v.source || '',
      year: v.year ?? null,
      revisionNote: `نسخة مكررة من ${row.questionCode}`,
      options,
      skillLinks: links,
    },
  };

  return { payload, links };
}
