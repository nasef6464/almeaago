import type { QuestionDetail, QuestionVersionWrite } from '../api/questionbank-client';

export const MAX_WRITTEN_QUESTION_UPDATES = 100;

export interface WrittenQuestionFigure {
  file: string;
  alt: string;
  description: string;
}

export interface WrittenQuestionUpdate {
  existingQuestionCode: string;
  number: number;
  section: number;
  stars: number;
  year?: number | null;
  page: number;
  tagArabic: string;
  text: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  hint: string;
  solvingStrategy: string;
  difficulty: string;
  aiContext: Record<string, unknown>;
  figure: WrittenQuestionFigure | null;
  correctionNote: string;
}

export interface WrittenQuestionParseResult {
  items: WrittenQuestionUpdate[];
  errors: string[];
}

const objectValue = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

const stringValue = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const positiveInt = (value: unknown): number => Number.isInteger(value) && Number(value) > 0 ? Number(value) : 0;

export function figureStem(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop()?.trim().toLowerCase() ?? '';
  return base.replace(/\.[^.]+$/, '');
}

export function parseWrittenQuestionUpdates(raw: string, figureFileNames: string[]): WrittenQuestionParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { items: [], errors: ['ملف JSON غير صالح.'] };
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { items: [], errors: ['يجب أن يحتوي الملف على مصفوفة أسئلة غير فارغة.'] };
  }
  if (parsed.length > MAX_WRITTEN_QUESTION_UPDATES) {
    return { items: [], errors: [`الحد الأقصى ${MAX_WRITTEN_QUESTION_UPDATES} سؤال في الدفعة الواحدة.`] };
  }

  const figureStems = new Map<string, number>();
  for (const name of figureFileNames) {
    if (!/\.(png|jpe?g|webp)$/i.test(name)) continue;
    const stem = figureStem(name);
    figureStems.set(stem, (figureStems.get(stem) ?? 0) + 1);
  }

  const errors: string[] = [];
  const items: WrittenQuestionUpdate[] = [];
  const seenCodes = new Set<string>();

  parsed.forEach((entry, index) => {
    const row = objectValue(entry);
    const label = `السؤال ${index + 1}`;
    if (!row) {
      errors.push(`${label}: الصيغة غير صحيحة.`);
      return;
    }
    const code = stringValue(row.existingQuestionCode);
    if (!code) errors.push(`${label}: كود السؤال الموجود مفقود.`);
    if (code && seenCodes.has(code)) errors.push(`${label}: كود السؤال مكرر (${code}).`);
    seenCodes.add(code);

    const options = Array.isArray(row.options) ? row.options.map(stringValue) : [];
    if (options.length !== 4 || options.some((option) => !option)) {
      errors.push(`${label}: يلزم أربعة اختيارات مكتوبة غير فارغة.`);
    }
    const correctIndex = Number(row.correctIndex);
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
      errors.push(`${label}: مؤشر الإجابة الصحيحة يجب أن يكون من 0 إلى 3.`);
    }
    const text = stringValue(row.text);
    const explanation = stringValue(row.explanation);
    if (!text) errors.push(`${label}: نص السؤال مفقود.`);
    if (!explanation) errors.push(`${label}: شرح السؤال مفقود.`);
    const number = positiveInt(row.number);
    const page = positiveInt(row.page);
    if (!number) errors.push(`${label}: رقم السؤال غير صالح.`);
    if (!page) errors.push(`${label}: رقم الصفحة غير صالح.`);
    const year = row.year == null ? row.year : Number(row.year);
    if (year !== undefined && year !== null && (!Number.isInteger(year) || year < 1900 || year > 2200)) {
      errors.push(`${label}: سنة السؤال غير صالحة.`);
    }
    const section = positiveInt(row.section);
    const stars = positiveInt(row.stars);
    const tagArabic = stringValue(row.tagArabic);
    const hint = stringValue(row.hint);
    const solvingStrategy = stringValue(row.solvingStrategy);
    if (!section || !stars) errors.push(`${label}: قسم السؤال أو نجومه غير صالح.`);
    if (!tagArabic || !hint || !solvingStrategy) errors.push(`${label}: وسم المهارة والتلميح واستراتيجية الحل مطلوبة.`);
    const difficulty = stringValue(row.difficulty).toLowerCase();
    if (!['easy', 'medium', 'hard'].includes(difficulty)) {
      errors.push(`${label}: صعوبة السؤال يجب أن تكون easy أو medium أو hard.`);
    }
    const aiContext = objectValue(row.aiContext);
    if (!aiContext) {
      errors.push(`${label}: مدخلات الذكاء الاصطناعي مفقودة.`);
    } else {
      const allowedAiKeys = new Set(['readableText', 'speechText', 'visualDescription', 'optionTexts', 'mathExpressions', 'concepts', 'requiredData']);
      if (Object.keys(aiContext).some((key) => !allowedAiKeys.has(key))) {
        errors.push(`${label}: مدخلات الذكاء الاصطناعي تحتوي حقولًا غير معروفة.`);
      }
      if (!stringValue(aiContext.readableText) || !stringValue(aiContext.speechText) || !stringValue(aiContext.visualDescription)) {
        errors.push(`${label}: نص الذكاء المقروء والمنطوق ووصف الرسم مطلوبة.`);
      }
      const readableOption = (value: string) => value.replace(/\$/g, '').trim();
      const aiOptions = Array.isArray(aiContext.optionTexts) ? aiContext.optionTexts.map(stringValue) : [];
      if (aiOptions.length !== 4 || aiOptions.some((option, optionIndex) => readableOption(option) !== readableOption(options[optionIndex]))) {
        errors.push(`${label}: نص اختيارات الذكاء الاصطناعي يجب أن يطابق الاختيارات الأربعة تمامًا.`);
      }
      const mathExpressions = Array.isArray(aiContext.mathExpressions) ? aiContext.mathExpressions : null;
      if (!mathExpressions || mathExpressions.some((entry) => {
        const expression = objectValue(entry);
        return !expression || !stringValue(expression.latex) || !stringValue(expression.spokenArabic)
          || Object.keys(expression).some((key) => !['latex', 'spokenArabic'].includes(key));
      })) {
        errors.push(`${label}: تعبيرات الرياضيات للذكاء الاصطناعي غير صالحة.`);
      }
      for (const key of ['concepts', 'requiredData'] as const) {
        const values = Array.isArray(aiContext[key]) ? aiContext[key].map(stringValue) : [];
        if (!values.length || values.some((value) => !value)) {
          errors.push(`${label}: مفاهيم الذكاء الاصطناعي وبيانات الحل مطلوبة.`);
          break;
        }
      }
    }

    let figure: WrittenQuestionFigure | null = null;
    if (row.figure !== null && row.figure !== undefined) {
      const rawFigure = objectValue(row.figure);
      const file = stringValue(rawFigure?.file);
      const alt = stringValue(rawFigure?.alt);
      const description = stringValue(rawFigure?.description);
      if (!file || !alt || !description) {
        errors.push(`${label}: بيانات الرسم ناقصة.`);
      } else {
        figure = { file, alt, description };
        const matches = figureStems.get(figureStem(file)) ?? 0;
        if (matches === 0) errors.push(`${label}: ملف الرسم ${file} غير مرفق بصيغة PNG أو JPEG أو WebP.`);
        if (matches > 1) errors.push(`${label}: يوجد أكثر من ملف رسم بالاسم الأساسي نفسه (${figureStem(file)}).`);
      }
    }

    const correctionNote = stringValue(row.correctionNote);
    const byteLength = (value: string) => new TextEncoder().encode(value).length;
    const revisionNote = correctionNote
      ? `تحديث مكتوب للسؤال ${number}. ${correctionNote}`
      : `تحديث مكتوب للسؤال ${number} من ملف تحديثات الأسئلة.`;
    if (byteLength(code) > 120 || byteLength(text) > 20000 || byteLength(explanation) > 30000
      || byteLength(hint) > 10000 || byteLength(solvingStrategy) > 20000
      || byteLength(figure?.alt ?? '') > 1000 || byteLength(revisionNote) > 1000
      || options.some((option) => byteLength(option) > 20000)) {
      errors.push(`${label}: أحد حقول السؤال أطول من حد الخادم.`);
    }

    items.push({
      existingQuestionCode: code,
      number,
      section,
      stars,
      year,
      page,
      tagArabic,
      text,
      options,
      correctIndex,
      explanation,
      hint,
      solvingStrategy,
      difficulty,
      aiContext: aiContext ?? {},
      figure,
      correctionNote,
    });
  });

  return { items: errors.length ? [] : items, errors };
}

type CurrentQuestionShape = Pick<QuestionDetail, 'workflowStatus' | 'options'> & {
  version: Pick<QuestionDetail['version'], 'type' | 'text' | 'correctOptionIndex' | 'explanation' | 'hint' | 'solvingStrategy' | 'optionsEmbeddedInImage' | 'imageAssetId' | 'imageAlt' | 'aiContext' | 'difficulty' | 'year' | 'sourceMeta' | 'revisionNote'>;
};

// Omission preserves the current year; explicit null clears it.
function effectiveWrittenYear(item: WrittenQuestionUpdate, currentYear: number | null): number | null {
  return item.year === undefined ? currentYear : item.year;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const object = objectValue(value);
  if (object) return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

export function isWrittenQuestionContentCurrent(item: WrittenQuestionUpdate, current: CurrentQuestionShape, figureSha256 = '', figureAssetSha256 = ''): boolean {
  const sourceMeta = objectValue(current.version.sourceMeta);
  const presentation = objectValue(sourceMeta?.learnerPresentation);
  const writtenUpdate = objectValue(sourceMeta?.writtenUpdate);
  const labels = Array.isArray(presentation?.optionLabels) ? presentation.optionLabels : [];
  return current.version.type === 'mcq'
    && current.version.text === item.text
    && current.version.correctOptionIndex === item.correctIndex
    && current.version.explanation === item.explanation
    && current.version.hint === item.hint
    && current.version.solvingStrategy === item.solvingStrategy
    && current.version.optionsEmbeddedInImage === false
    && current.version.imageAlt === (item.figure?.alt ?? '')
    && canonicalJson(current.version.aiContext) === canonicalJson(item.aiContext)
    && current.version.difficulty.toLowerCase() === item.difficulty
    && current.version.year === effectiveWrittenYear(item, current.version.year)
    && writtenUpdate?.questionNumber === item.number
    && writtenUpdate?.section === item.section
    && writtenUpdate?.stars === item.stars
    && writtenUpdate?.page === item.page
    && writtenUpdate?.tagArabic === item.tagArabic
    && writtenUpdate?.figureDescription === (item.figure?.description ?? '')
    && writtenUpdate?.figureFileStem === (item.figure ? figureStem(item.figure.file) : '')
    && writtenUpdate?.correctionNote === item.correctionNote
    && (item.figure
      ? Boolean(current.version.imageAssetId) && Boolean(figureSha256) && writtenUpdate?.figureSha256 === figureSha256
        && Boolean(figureAssetSha256) && writtenUpdate?.figureAssetSha256 === figureAssetSha256
      : !current.version.imageAssetId && writtenUpdate?.figureSha256 === '' && writtenUpdate?.figureAssetSha256 === '')
    && current.version.revisionNote === (item.correctionNote
      ? `تحديث مكتوب للسؤال ${item.number}. ${item.correctionNote}`
      : `تحديث مكتوب للسؤال ${item.number} من ملف تحديثات الأسئلة.`)
    && current.options.length === item.options.length
    && current.options.every((option, index) => option.index === index && option.text === item.options[index] && !option.assetId)
    && presentation?.questionNumber === String(item.number)
    && presentation?.showQuestionNumber === true
    && presentation?.showOptionLabels === true
    && presentation?.optionLabelStyle === 'latin'
    && presentation?.showOptionText === true
    && labels.length === 4
    && labels.every((label, index) => label === ['A', 'B', 'C', 'D'][index]);
}

export function isWrittenQuestionAlreadyUpdated(item: WrittenQuestionUpdate, current: CurrentQuestionShape, figureSha256 = '', figureAssetSha256 = ''): boolean {
  return current.workflowStatus === 'approved' && isWrittenQuestionContentCurrent(item, current, figureSha256, figureAssetSha256);
}

type CurrentVersionSource = Pick<QuestionDetail, 'pathId' | 'subjectId' | 'skillLinks'> & {
  version: Pick<QuestionDetail['version'], 'source' | 'examType' | 'videoUrl' | 'voiceExplanation' | 'sourceMeta' | 'year'>;
};

export interface WrittenQuestionClassification {
  pathId: string;
  subjectId: string;
  skillLinks: QuestionDetail['skillLinks'];
}

export function buildWrittenQuestionVersion(
  item: WrittenQuestionUpdate,
  current: CurrentVersionSource,
  imageAssetId: string,
  figureSha256 = '',
  figureAssetSha256 = '',
): QuestionVersionWrite {
  const currentSourceMeta = objectValue(current.version.sourceMeta) ?? {};
  const voiceExplanation = objectValue(current.version.voiceExplanation) ?? {};
  return {
    pathId: current.pathId,
    subjectId: current.subjectId,
    type: 'mcq',
    text: item.text,
    imageAssetId: item.figure ? imageAssetId : '',
    imageAlt: item.figure?.alt ?? '',
    optionsEmbeddedInImage: false,
    correctOptionIndex: item.correctIndex,
    explanation: item.explanation,
    hint: item.hint,
    solvingStrategy: item.solvingStrategy,
    videoUrl: current.version.videoUrl || '',
    sourceMeta: {
      ...currentSourceMeta,
      writtenUpdate: {
        questionNumber: item.number,
        section: item.section,
        stars: item.stars,
        page: item.page,
        tagArabic: item.tagArabic,
        figureDescription: item.figure?.description ?? '',
        figureFileStem: item.figure ? figureStem(item.figure.file) : '',
        figureSha256: item.figure ? figureSha256 : '',
        figureAssetSha256: item.figure ? figureAssetSha256 : '',
        correctionNote: item.correctionNote,
      },
      learnerPresentation: {
        questionNumber: String(item.number),
        showQuestionNumber: true,
        showOptionLabels: true,
        showOptionText: true,
        optionLabelStyle: 'latin',
        optionLabels: ['A', 'B', 'C', 'D'],
      },
    },
    aiContext: item.aiContext,
    voiceExplanation,
    difficulty: item.difficulty,
    examType: current.version.examType || '',
    source: current.version.source || '',
    year: effectiveWrittenYear(item, current.version.year),
    revisionNote: item.correctionNote
      ? `تحديث مكتوب للسؤال ${item.number}. ${item.correctionNote}`
      : `تحديث مكتوب للسؤال ${item.number} من ملف تحديثات الأسئلة.`,
    options: item.options.map((text) => ({ text, assetId: '' })),
    skillLinks: current.skillLinks,
  };
}

export function buildWrittenQuestionCreateVersion(
  item: WrittenQuestionUpdate,
  classification: WrittenQuestionClassification,
  imageAssetId: string,
  figureSha256 = '',
  figureAssetSha256 = '',
): QuestionVersionWrite {
  return buildWrittenQuestionVersion(item, {
    pathId: classification.pathId,
    subjectId: classification.subjectId,
    skillLinks: classification.skillLinks,
    version: { source: '', examType: '', videoUrl: '', voiceExplanation: {}, sourceMeta: {}, year: item.year ?? null },
  }, imageAssetId, figureSha256, figureAssetSha256);
}
