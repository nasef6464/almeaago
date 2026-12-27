import type { QuestionDetail, QuestionVersionWrite } from '../api/questionbank-client';
import type { QuestionPresentationPreset } from './questionPresentationDefaults';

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

export interface WrittenQuestionUpdate {
  existingQuestionCode: string;
  number: number;
  section: number;
  stars: number;
  year?: number | null;
  page: number;
  tagArabic: string;
  text: string;
  options: WrittenQuestionOption[];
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
}

const objectValue = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

const stringValue = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const positiveInt = (value: unknown): number => Number.isInteger(value) && Number(value) > 0 ? Number(value) : 0;

export function figureStem(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop()?.trim().toLowerCase() ?? '';
  return base.replace(/\.[^.]+$/, '');
}

/**
 * Owner rule: the drawn choice is the answer — no descriptive text beside
 * an option figure. Empty text, a bare label letter, a value, a unit
 * abbreviation, a variable or a math expression are allowed ("5 cm", "x",
 * "x=5", "π", "sin 30"); real words (Arabic or Latin) are descriptive, and
 * one descriptive token rejects the whole text. Tables are text, not
 * figures, so they never reach this check.
 */
const MATH_FUNCTION_TOKENS = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'log', 'ln', 'lim', 'max', 'min', 'exp', 'det',
  'جا', 'جتا', 'ظا', 'قا', 'قتا', 'ظتا',
]);
const UNIT_TOKENS = new Set([
  'cm', 'mm', 'km', 'dm', 'nm', 'µm', 'um', 'kg', 'mg', 'ml', 'cl', 'dl',
  'min', 'ms', 'ns', 'hz', 'khz', 'mhz', 'pa', 'kpa', 'mpa', 'mol', 'cd',
  'lx', 'lm', 'wb', 'ev', 'kev', 'au', 'ly', 'rad', 'sr', 'rpm', 'mph',
  'سم', 'ملم', 'كم', 'كجم', 'غم', 'مل',
]);
const LATEX_MATH_COMMANDS = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'log', 'ln', 'lim', 'max', 'min', 'exp', 'det',
  'pi', 'theta', 'alpha', 'beta', 'gamma', 'delta', 'lambda', 'mu', 'sigma',
  'phi', 'omega', 'infty', 'frac', 'dfrac', 'tfrac', 'sqrt', 'cdot', 'times',
  'div', 'pm', 'mp', 'leq', 'geq', 'neq', 'approx', 'circ', 'degree', 'angle',
  'triangle', 'perp', 'parallel', 'cong', 'sim', 'propto', 'in', 'notin',
  'subset', 'cup', 'cap', 'emptyset', 'left', 'right', 'overline', 'underline',
  'hat', 'vec', 'bar', 'quad', 'qquad', 'displaystyle', 'limits',
]);

function isAllowedOptionToken(rawToken: string): boolean {
  // Drop attached value punctuation and super/subscripts: "30°", "50%", "cm²".
  const token = rawToken
    .replace(/[²³¹⁰⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]/gu, '')
    .replace(/[\p{Mn}\p{Me}]/gu, '')
    .replace(/°/g, '')
    .replace(/[%٪‰'′″]+$/u, '');
  if (!token || /^[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?$/u.test(token)) return true;
  if (token === 'و') return false; // Arabic conjunction is a word, not a variable
  if (/^[\u0370-\u03ff]\p{L}$|^\p{L}[\u0370-\u03ff]$/u.test(token)) return true; // Δx, xθ
  if (/^\p{L}$/u.test(token)) return true; // label, variable, Greek or Arabic symbol
  if (/^[A-Z]{1,4}$/.test(token)) return true; // segment/triangle name, DNA, …
  const lower = token.toLowerCase();
  if (MATH_FUNCTION_TOKENS.has(lower) || UNIT_TOKENS.has(lower)) return true;
  // Value or variable with an attached unit/function: "5cm", "sin30", "٥سم".
  const attached = token.replace(/^[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?/u, '');
  if (attached !== token && attached && isAllowedOptionToken(attached)) return true;
  // Variable or function with an attached number: "x1", "log2".
  const numbered = token.replace(/[\d٠-٩]+$/u, '');
  if (numbered !== token && numbered && isAllowedOptionToken(numbered)) return true;
  // Chemical formula: "H2O", "NaCl", "CO2" (a spelled word does not match).
  if (/^(?:[A-Z][a-z]?[\d٠-٩]*)+$/u.test(token) && /\d/u.test(token)) return true;
  if (/^(?:[A-Z][a-z]?){2,}$/.test(token)) return true;
  // Derivative notation: "dy/dx".
  if (/^d\p{L}\/d\p{L}$/u.test(token)) return true;
  return false;
}

export function isDescriptiveOptionTextWithFigure(text: string): boolean {
  let value = text
    .replace(/&(?:nbsp|#160);/gi, ' ')
    .replace(/&pi;/gi, 'π').replace(/&theta;/gi, 'θ').replace(/&deg;/gi, '°')
    .replace(/&(?:amp|lt|gt|quot|#39);/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  // LaTeX: \text{…} carries real text and is checked as words; known math
  // commands are symbols. Inside $…$ bare letters are math variables, but an
  // Arabic word there is still descriptive text.
  let descriptive = false;
  const checkTextGroup = (inner: string) => {
    if (inner.split(/[^\p{L}\p{N}]+/u).some((token) => token && !isAllowedOptionToken(token))) {
      descriptive = true;
    }
  };
  value = value.replace(/\\(?:text|mathrm|operatorname|textbf|textit)\{([^{}]*)\}/g, (_match, inner: string) => {
    checkTextGroup(inner);
    return ' ';
  });
  value = value.replace(/\$([^$]*)\$/g, (_match, inner: string) => {
    if (/[\u0600-\u06FF]{2,}/u.test(inner.replace(/\\[a-zA-Z]+/g, ' '))) descriptive = true;
    // Bare Latin letter runs inside math delimiters are variable products
    // ("$y=mx+b$"); descriptive Latin must use \text{…}, checked above.
    return ` ${inner.replace(/\\[a-zA-Z]+/g, ' ').replace(/[A-Za-z]{2,}/g, ' ')} `;
  });
  value = value.replace(/\\([a-zA-Z]+)/g, (match, command: string) =>
    LATEX_MATH_COMMANDS.has(command.toLowerCase()) ? ' ' : match.slice(1));
  if (descriptive) return true;
  // A leading label prefix ("A) 5 cm", "ب- π") is the label, not description.
  value = value.trim().replace(/^\(?[A-Fa-fأبجدهو]\s*[).:\-]\s+/u, '');
  const tokens = value.split(/[\s,;:()[\]{}|/\\=+<>≤≥≠≈±*×÷^_~→∈∉⊂∪∩!?؟،؛\-–—·•√∠∞∥⊥≅∼∝∴∵△○$€£¥]+/u);
  return tokens.some((token) => token && !isAllowedOptionToken(token));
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
    if (options.some((option) => option.figure && isDescriptiveOptionTextWithFigure(option.text))) {
      errors.push(`${label}: نص وصفي بجانب رسم اختيار مرفوض؛ الرسمة هي الإجابة، فاترك نص الاختيار فارغًا أو حرفًا أو قيمة أو تعبيرًا رياضيًا فقط.`);
    }
    const mathDirection = mathDirectionOf(row.mathDirection);
    // Presentation carries one math direction per question; an option
    // direction that differs would be silently lost, so reject it loudly.
    if (options.some((option) => option.mathDirection && option.mathDirection !== mathDirection)) {
      errors.push(`${label}: اتجاه رياضيات الاختيار يجب أن يطابق اتجاه رياضيات السؤال.`);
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
    const revisionNote = correctionNote
      ? `تحديث مكتوب للسؤال ${number}. ${correctionNote}`
      : `تحديث مكتوب للسؤال ${number} من ملف تحديثات الأسئلة.`;
    if (byteLength(code) > 120 || byteLength(text) > 20000 || byteLength(explanation) > 30000
      || byteLength(hint) > 10000 || byteLength(solvingStrategy) > 20000
      || byteLength(figure?.alt ?? '') > 1000 || byteLength(revisionNote) > 1000
      || options.some((option) => byteLength(option.text) > 20000 || byteLength(option.figure?.alt ?? '') > 1000)) {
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
      mathDirection,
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

export function isWrittenQuestionContentCurrent(item: WrittenQuestionUpdate, current: CurrentQuestionShape, figureSha256 = '', figureAssetSha256 = '', optionFigureSha256: string[] = [], optionFigureAssetSha256: string[] = []): boolean {
  const sourceMeta = objectValue(current.version.sourceMeta);
  const writtenUpdate = objectValue(sourceMeta?.writtenUpdate);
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
    && canonicalJson(writtenUpdate?.optionFigures ?? item.options.map(() => null)) === canonicalJson(item.options.map((rawOption, index) => { const option = normalizeWrittenOption(rawOption); return option.figure ? {
      fileStem: figureStem(option.figure.file), alt: option.figure.alt, description: option.figure.description,
      mathDirection: option.mathDirection ?? '', sha256: optionFigureSha256[index] ?? '',
      assetSha256: optionFigureAssetSha256[index] ?? '',
    } : null; }))
    && (writtenUpdate?.mathDirection ?? '') === (item.mathDirection ?? '')
    && current.options.length === item.options.length
    && current.options.every((option, index) => option.index === index
      && option.text === normalizeWrittenOption(item.options[index]).text
      && (normalizeWrittenOption(item.options[index]).figure
        ? Boolean(option.assetId) && Boolean(optionFigureSha256[index]) && Boolean(optionFigureAssetSha256[index])
        : !option.assetId));
}

export function isWrittenQuestionAlreadyUpdated(item: WrittenQuestionUpdate, current: CurrentQuestionShape, figureSha256 = '', figureAssetSha256 = '', optionFigureSha256: string[] = [], optionFigureAssetSha256: string[] = []): boolean {
  return current.workflowStatus === 'approved'
    && isWrittenQuestionContentCurrent(item, current, figureSha256, figureAssetSha256, optionFigureSha256, optionFigureAssetSha256);
}

type CurrentVersionSource = Pick<QuestionDetail, 'pathId' | 'subjectId' | 'skillLinks'> & {
  version: Pick<QuestionDetail['version'], 'source' | 'examType' | 'videoUrl' | 'voiceExplanation' | 'sourceMeta' | 'year'>;
};

export interface WrittenQuestionClassification {
  pathId: string;
  subjectId: string;
  skillLinks: QuestionDetail['skillLinks'];
  presentationDefault?: QuestionPresentationPreset;
}

function defaultWrittenLearnerPresentation(questionNumber: number, preset: QuestionPresentationPreset, mathDirection?: 'ltr' | 'rtl'): Record<string, unknown> {
  const arabic = preset.optionLabelStyle === 'arabic';
  return {
    questionNumber: String(questionNumber),
    showQuestionNumber: true,
    showOptionLabels: true,
    showOptionText: true,
    optionLabelStyle: preset.optionLabelStyle,
    optionLabels: arabic ? ['أ', 'ب', 'ج', 'د'] : ['A', 'B', 'C', 'D'],
    mathDirection: mathDirection ?? preset.mathDirection,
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
): QuestionVersionWrite {
  const currentSourceMeta = objectValue(current.version.sourceMeta) ?? {};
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
        optionFigures: item.options.map((rawOption, index) => { const option = normalizeWrittenOption(rawOption); return option.figure ? {
          fileStem: figureStem(option.figure.file), alt: option.figure.alt,
          description: option.figure.description, mathDirection: option.mathDirection ?? '',
          sha256: optionFigureSha256[index] ?? '', assetSha256: optionFigureAssetSha256[index] ?? '',
        } : null; }),
      },
      ...(currentPresentation
        ? { learnerPresentation: item.mathDirection ? { ...currentPresentation, mathDirection: item.mathDirection } : currentPresentation }
        : item.mathDirection ? { learnerPresentation: { mathDirection: item.mathDirection } } : {}),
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
    options: item.options.map((rawOption, index) => { const option = normalizeWrittenOption(rawOption); return { text: option.text, assetId: option.figure ? (optionAssetIds[index] ?? '') : '' }; }),
    skillLinks: current.skillLinks,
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
    version: { source: '', examType: '', videoUrl: '', voiceExplanation: {}, sourceMeta: {}, year: item.year ?? null },
  }, imageAssetId, figureSha256, figureAssetSha256, optionAssetIds, optionFigureSha256, optionFigureAssetSha256);
  return {
    ...created,
    sourceMeta: {
      ...created.sourceMeta,
      learnerPresentation: defaultWrittenLearnerPresentation(item.number, classification.presentationDefault ?? { optionLabelStyle: 'arabic', mathDirection: 'ltr' }, item.mathDirection),
    },
  };
}
