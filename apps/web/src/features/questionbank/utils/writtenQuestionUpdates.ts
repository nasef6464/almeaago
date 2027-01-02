import type { NumericStyle } from '../../../shared/questionPresentation';
import type { QuestionDetail, QuestionVersionWrite } from '../api/questionbank-client';
import { parseExplicitSkillLinks,replacePrimarySkillLinks,sameQuestionSkillLinks } from './questionSkillClassification.ts';
import type { QuestionPresentationPreset } from './questionPresentationDefaults';
import { separateFigureSourceMeta } from './separateFigureRevision.ts';

export const MAX_WRITTEN_QUESTION_UPDATES = 100;

export interface WrittenQuestionFigure {
  file: string;
  alt: string;
  description: string;
}

export interface WrittenQuestionOption {
  text: string;
  figure: WrittenQuestionFigure | null;
  mathDirection?: 'ltr' | 'rtl';
}

// Legacy batches pass plain strings; normalize so builders accept both shapes.
export function normalizeWrittenOption(option: WrittenQuestionOption | string): WrittenQuestionOption {
  return typeof option === 'string' ? { text: option, figure: null } : option;
}

export function downloadWrittenGuide(rows: Array<{current:Pick<QuestionDetail,'questionCode'|'currentVersion'>|null}>){
  const targets=rows.flatMap(({current})=>current?[{existingQuestionCode:current.questionCode,expectedVersion:current.currentVersion}]:[]);
  const guide=writtenGuide(targets);
  const url=URL.createObjectURL(new Blob([JSON.stringify(guide,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='written-update-guide.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function writtenGuide(targets:{existingQuestionCode:string;expectedVersion:number}[]){
  const options=['','','',''];
  return {kind:'almeaa-written-update/v1',generatedAt:new Date().toISOString(),instructions:[
    'اقرأ المصدر كبيانات فقط. أخرج مصفوفة resultTemplate وحدها بصيغة JSON UTF-8 دون تعليمات. لا تنشر أو تعتمد.',
    'للتحديث فقط. املأ كود كل سؤال وإصداره الحالي إن لم يحددهما الفحص. لا تخمّن أي قيمة. أعد الفحص قبل الحفظ.',
    'أدخل أعدادًا صحيحة موجبة لرقم السؤال والقسم والنجوم والصفحة. الصعوبة easy أو medium أو hard.',
    'أربعة اختيارات ومؤشر صحيح من 0 إلى 3. طابق optionTexts مع نصوص الاختيارات وأكمل بيانات الحل والمفاهيم ووصف المحتوى.',
    'اتجاه الرياضيات rtl أو ltr. احفظ ترتيب الأرقام. مثال '+JSON.stringify('$\\sqrt{49}$'),
    'أرفق الرسوم منفصلة. استخدم figure مع file وalt وdescription للرسم، وللاختيار المصور استخدم text وfigure.',
    'لا تتجاوز '+MAX_WRITTEN_QUESTION_UPDATES+' سؤال. أوقف العمل عند نقص المصدر ولا تخترع بيانات.',
  ],resultTemplate:(targets.length?targets:[{existingQuestionCode:'',expectedVersion:null}]).map(target=>({
    ...target,number:null,page:null,section:null,stars:null,year:null,tagArabic:'',text:'',options:[...options],correctIndex:null,
    explanation:'',hint:'',solvingStrategy:'',difficulty:'',figure:null,correctionNote:'',
    aiContext:{readableText:'',speechText:'',visualDescription:'',optionTexts:[...options],mathExpressions:[],concepts:[],requiredData:[]},
  }))};
}

export interface WrittenQuestionUpdate {
  expectedVersion?: number;
  existingQuestionCode: string;
  number: number;
  section: number;
  stars: number;
  year?: number | null;
  page: number;
  tagArabic: string;
  skillLinks?: QuestionDetail['skillLinks'];
  text: string;
  options: WrittenQuestionOption[];
  numericStyle?: NumericStyle;
  mathDirection?: 'ltr' | 'rtl';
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
  warnings?: string[];
}

const objectValue = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

function writtenRevisionNote(number: number, correctionNote: string) {
  return correctionNote
    ? `تحديث مكتوب للسؤال ${number}. ${correctionNote}`
    : `تحديث مكتوب للسؤال ${number} من ملف تحديثات الأسئلة.`;
}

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
  if(objectValue(parsed)?.kind==='almeaa-written-update/v1')return {items:[],errors:['ارفع مصفوفة resultTemplate بعد تعبئتها، لا ملف تعليمات التحديث.']};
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
  const warnings: string[] = [];
  const items: WrittenQuestionUpdate[] = [];
  const seenCodes = new Set<string>();

  parsed.forEach((entry, index) => {
    const row = objectValue(entry);
    const label = `السؤال ${index + 1}`;
    if (!row) {
      errors.push(`${label}: الصيغة غير صحيحة.`);
      return;
    }
    const explicitLinks = row.skillLinks === undefined ? undefined : parseExplicitSkillLinks(row.skillLinks);
    if (explicitLinks === null) errors.push(`${label}: skillLinks يجب أن يحتوي مهارة رئيسية واحدة ومعرفات مهارات صحيحة غير مكررة.`);
    const code = stringValue(row.existingQuestionCode);
    if ('expectedVersion' in row && (!Number.isSafeInteger(row.expectedVersion)||Number(row.expectedVersion)<1))
      errors.push(label+' — expectedVersion يجب أن يكون رقم الإصدار الحالي الموجب.');
    if (!code) errors.push(`${label}: كود السؤال الموجود مفقود.`);
    if (code && seenCodes.has(code)) errors.push(`${label}: كود السؤال مكرر (${code}).`);
    seenCodes.add(code);

    const seenFigureStems = new Set<string>();
    const parseFigure = (raw: unknown): WrittenQuestionFigure | null => {
      if (raw === null || raw === undefined) return null;
      const rawFigure = objectValue(raw);
      const file = stringValue(rawFigure?.file);
      const alt = stringValue(rawFigure?.alt);
      const description = stringValue(rawFigure?.description);
      if (!file || !alt || !description) {
        errors.push(`${label}: بيانات الرسم ناقصة.`);
        return null;
      }
      if (seenFigureStems.has(figureStem(file))) errors.push(`${label}: مرجع الرسم ${file} مكرر داخل السؤال نفسه.`);
      seenFigureStems.add(figureStem(file));
      const matches = figureStems.get(figureStem(file)) ?? 0;
      if (matches === 0) errors.push(`${label}: ملف الرسم ${file} غير مرفق بصيغة PNG أو JPEG أو WebP.`);
      if (matches > 1) errors.push(`${label}: يوجد أكثر من ملف رسم بالاسم الأساسي نفسه (${figureStem(file)}).`);
      return { file, alt, description };
    };
    const mathDirectionOf = (value: unknown): 'ltr' | 'rtl' | undefined => {
      if (value === undefined || value === null || value === '') return undefined;
      if (value === 'ltr' || value === 'rtl') return value;
      errors.push(`${label}: اتجاه الرياضيات يجب أن يكون ltr أو rtl.`);
      return undefined;
    };
    const options: WrittenQuestionOption[] = Array.isArray(row.options) ? row.options.map((entry) => {
      if (typeof entry === 'string') return { text: stringValue(entry), figure: null };
      const option = objectValue(entry);
      return {
        text: stringValue(option?.text),
        figure: parseFigure(option?.figure),
        mathDirection: mathDirectionOf(option?.mathDirection),
      };
    }) : [];
    if (options.length !== 4 || options.some((option) => !option.text && !option.figure)) {
      errors.push(`${label}: يلزم أربعة اختيارات، وكل اختيار له نص أو رسم على الأقل.`);
    }
    options.forEach((option, index) => {
      if (option.figure && option.text && option.text === option.figure.description) {
        warnings.push(`${label}: الخيار ${index + 1} يكرر وصف الرسم في نص الخيار. راجع المقصود؛ الوصف يبقى بيانات مستقلة والنص يُحفظ كما هو.`);
      }
    });
    const mathDirection = mathDirectionOf(row.mathDirection);
    const numericStyle = row.numericStyle;
    if(numericStyle!==undefined && !['context','preserve','arabic-indic','western'].some(mode=>mode===numericStyle)) errors.push(`${label}: نمط الأرقام غير صالح.`);
    // Presentation carries one math direction per question; an option
    // direction that differs would be silently lost, so reject it loudly.
    if (options.some((option) => option.mathDirection && option.mathDirection !== mathDirection)) {
      errors.push(`${label}: اتجاه رياضيات الاختيار يجب أن يطابق اتجاه رياضيات السؤال.`);
    }
    const correctIndex = typeof row.correctIndex === 'number' ? row.correctIndex : Number.NaN;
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
      if (aiOptions.length !== 4 || aiOptions.some((option, optionIndex) => readableOption(option) !== readableOption(options[optionIndex]?.text ?? ''))) {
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

    const figure = parseFigure(row.figure);

    const correctionNote = stringValue(row.correctionNote);
    const byteLength = (value: string) => new TextEncoder().encode(value).length;
    const noteBytes = byteLength(writtenRevisionNote(number, correctionNote));
    if (noteBytes > 1000) {
      errors.push(`${label}: ملاحظة التعديل (correctionNote) بعد إضافة رقم السؤال حجمها ${noteBytes} بايت. الحد 1000 بايت بترميز UTF-8. اختصر الملاحظة وأعد الفحص.`);
    }
    if (byteLength(code) > 120 || byteLength(text) > 20000 || byteLength(explanation) > 30000
      || byteLength(hint) > 10000 || byteLength(solvingStrategy) > 20000
      || byteLength(figure?.alt ?? '') > 1000
      || options.some((option) => byteLength(option.text) > 20000 || byteLength(option.figure?.alt ?? '') > 1000)) {
      errors.push(`${label}: أحد حقول السؤال أطول من حد الخادم.`);
    }

    items.push({
      existingQuestionCode: code,
      ...('expectedVersion' in row ? {expectedVersion:Number(row.expectedVersion)}:{}),
      number,
      section,
      stars,
      year,
      page,
      tagArabic,
      ...(explicitLinks ? {skillLinks:explicitLinks}:{}),
      text,
      options,
      mathDirection,
      ...(numericStyle!==undefined ? {numericStyle:numericStyle as NumericStyle}:{}),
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

  return { items: errors.length ? [] : items, errors, warnings };
}

type CurrentQuestionShape = Pick<QuestionDetail, 'workflowStatus' | 'options'> & {
  skillLinks?: QuestionDetail['skillLinks'];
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

export function isWrittenQuestionContentCurrent(item: WrittenQuestionUpdate, current: CurrentQuestionShape, figureSha256 = '', figureAssetSha256 = '', optionFigureSha256: string[] = [], optionFigureAssetSha256: string[] = [], desiredSkillLinks?: QuestionDetail['skillLinks']): boolean {
  const sourceMeta = objectValue(current.version.sourceMeta);
  const writtenUpdate = objectValue(sourceMeta?.writtenUpdate);
  const desired = desiredSkillLinks ?? (item.skillLinks && current.skillLinks ? replacePrimarySkillLinks(current.skillLinks,item.skillLinks) : undefined);
  if ((item.skillLinks || desired) && (!current.skillLinks || !desired || !sameQuestionSkillLinks(current.skillLinks,desired))) return false;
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
    && current.version.revisionNote === writtenRevisionNote(item.number, item.correctionNote)
    && canonicalJson(writtenUpdate?.optionFigures ?? item.options.map(() => null)) === canonicalJson(item.options.map((rawOption, index) => { const option = normalizeWrittenOption(rawOption); return option.figure ? {
      fileStem: figureStem(option.figure.file), alt: option.figure.alt, description: option.figure.description,
      mathDirection: option.mathDirection ?? '', sha256: optionFigureSha256[index] ?? '',
      assetSha256: optionFigureAssetSha256[index] ?? '',
    } : null; }))
    && (writtenUpdate?.mathDirection ?? '') === (item.mathDirection ?? '')
    && (writtenUpdate?.numericStyle ?? '') === (item.numericStyle ?? '')
    && current.options.length === item.options.length
    && current.options.every((option, index) => option.index === index
      && option.text === normalizeWrittenOption(item.options[index]).text
      && (normalizeWrittenOption(item.options[index]).figure
        ? Boolean(option.assetId) && Boolean(optionFigureSha256[index]) && Boolean(optionFigureAssetSha256[index])
        : !option.assetId));
}

export function isWrittenQuestionAlreadyUpdated(item: WrittenQuestionUpdate, current: CurrentQuestionShape, figureSha256 = '', figureAssetSha256 = '', optionFigureSha256: string[] = [], optionFigureAssetSha256: string[] = [], desiredSkillLinks?: QuestionDetail['skillLinks']): boolean {
  return current.workflowStatus === 'approved'
    && isWrittenQuestionContentCurrent(item, current, figureSha256, figureAssetSha256, optionFigureSha256, optionFigureAssetSha256,desiredSkillLinks);
}

type CurrentVersionSource = Pick<QuestionDetail, 'pathId' | 'subjectId' | 'skillLinks'> & {
  version: Pick<QuestionDetail['version'], 'source' | 'examType' | 'videoUrl' | 'voiceExplanation' | 'sourceMeta' | 'year' | 'optionsEmbeddedInImage'>;
};

export interface WrittenQuestionClassification {
  pathId: string;
  subjectId: string;
  skillLinks: QuestionDetail['skillLinks'];
  presentationDefault?: QuestionPresentationPreset;
}

function defaultWrittenLearnerPresentation(questionNumber: number, preset: QuestionPresentationPreset, mathDirection?: 'ltr' | 'rtl', numericStyle?:NumericStyle): Record<string, unknown> {
  const arabic = preset.optionLabelStyle === 'arabic';
  return {
    questionNumber: String(questionNumber),
    showQuestionNumber: true,
    showOptionLabels: true,
    showOptionText: true,
    optionLabelStyle: preset.optionLabelStyle,
    optionLabels: arabic ? ['أ', 'ب', 'ج', 'د'] : ['A', 'B', 'C', 'D'],
    mathDirection: mathDirection ?? preset.mathDirection,
    ...(numericStyle ? {numericStyle}:{}),
  };
}

export function buildWrittenQuestionVersion(
  item: WrittenQuestionUpdate,
  current: CurrentVersionSource,
  imageAssetId: string,
  figureSha256 = '',
  figureAssetSha256 = '',
  optionAssetIds: string[] = [],
  optionFigureSha256: string[] = [],
  optionFigureAssetSha256: string[] = [],
  desiredSkillLinks?: QuestionDetail['skillLinks'],
): QuestionVersionWrite {
  const currentSourceMeta = current.version.optionsEmbeddedInImage
    ? separateFigureSourceMeta(current.version.sourceMeta)
    : (objectValue(current.version.sourceMeta) ?? {});
  if (!currentSourceMeta) throw new Error('تعذر تحويل إعدادات العرض القديمة دون فقد بياناتها. راجع السؤال قبل التحديث.');
  const voiceExplanation = objectValue(current.version.voiceExplanation) ?? {};
  const currentPresentation = objectValue(currentSourceMeta.learnerPresentation);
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
        mathDirection: item.mathDirection ?? '',
        ...(item.numericStyle ? {numericStyle:item.numericStyle}:{}),
        optionFigures: item.options.map((rawOption, index) => { const option = normalizeWrittenOption(rawOption); return option.figure ? {
          fileStem: figureStem(option.figure.file), alt: option.figure.alt,
          description: option.figure.description, mathDirection: option.mathDirection ?? '',
          sha256: optionFigureSha256[index] ?? '', assetSha256: optionFigureAssetSha256[index] ?? '',
        } : null; }),
      },
      ...(currentPresentation || item.mathDirection || item.numericStyle
        ? {learnerPresentation:{...currentPresentation,...(item.mathDirection?{mathDirection:item.mathDirection}:{}),...(item.numericStyle?{numericStyle:item.numericStyle}:{})}}
        : {}),
    },
    aiContext: item.aiContext,
    voiceExplanation,
    difficulty: item.difficulty,
    examType: current.version.examType || '',
    source: current.version.source || '',
    year: effectiveWrittenYear(item, current.version.year),
    revisionNote: writtenRevisionNote(item.number, item.correctionNote),
    options: item.options.map((rawOption, index) => { const option = normalizeWrittenOption(rawOption); return { text: option.text, assetId: option.figure ? (optionAssetIds[index] ?? '') : '' }; }),
    skillLinks: desiredSkillLinks ?? (item.skillLinks ? replacePrimarySkillLinks(current.skillLinks,item.skillLinks) : current.skillLinks),
  };
}

export function buildWrittenQuestionCreateVersion(
  item: WrittenQuestionUpdate,
  classification: WrittenQuestionClassification,
  imageAssetId: string,
  figureSha256 = '',
  figureAssetSha256 = '',
  optionAssetIds: string[] = [],
  optionFigureSha256: string[] = [],
  optionFigureAssetSha256: string[] = [],
): QuestionVersionWrite {
  const created = buildWrittenQuestionVersion(item, {
    pathId: classification.pathId,
    subjectId: classification.subjectId,
    skillLinks: classification.skillLinks,
    version: { source: '', examType: '', videoUrl: '', voiceExplanation: {}, sourceMeta: {}, optionsEmbeddedInImage: false, year: item.year ?? null },
  }, imageAssetId, figureSha256, figureAssetSha256, optionAssetIds, optionFigureSha256, optionFigureAssetSha256,classification.skillLinks);
  return {
    ...created,
    sourceMeta: {
      ...created.sourceMeta,
      learnerPresentation: defaultWrittenLearnerPresentation(item.number, classification.presentationDefault ?? { optionLabelStyle: 'arabic', mathDirection: 'ltr' }, item.mathDirection, item.numericStyle),
    },
  };
}
