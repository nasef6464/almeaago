import { pathPresentation, type LearnerQuestionPresentation } from '../../../shared/questionPresentation.ts';
import { lintQuestionMathFields, type MathAuthoringField, type MathAuthoringFieldWarning } from '../../../lib/questionMathAuthoring.ts';

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : {};
}

/** Accept canonical authoring version(s), not learner answers or other records. */
export function inspectAuthoringMath(versions: readonly unknown[], effectivePresentation?: LearnerQuestionPresentation): MathAuthoringFieldWarning[] {
  const fields: MathAuthoringField[] = [];
  versions.slice(0,100).forEach((value,index) => {
    const version = object(value);
    const mathDirection: 'rtl'|'ltr' = (effectivePresentation?.mathDirection ?? object(object(version.sourceMeta).learnerPresentation).mathDirection) === 'rtl' ? 'rtl' : 'ltr';
    const prefix = versions.length > 1 ? `سؤال ${index+1} — ` : '';
    const add = (label: string, content: unknown) => {
      if (typeof content === 'string' && content.trim()) fields.push({ label: prefix+label, value:content, mathDirection });
    };
    add('نص السؤال', version.text);
    add('القطعة', object(version.sourceMeta).passage);
    add('الشرح', version.explanation);
    add('التلميح', version.hint);
    add('استراتيجية الحل', version.solvingStrategy);
    if (Array.isArray(version.options)) version.options.slice(0,12).forEach((option,i)=>add(`الخيار ${i+1}`,object(option).text));
  });
  return lintQuestionMathFields(fields);
}

/** Client-side approval preflight: one exact staff revision, no approval if the
 * renderer cannot certify its formula syntax. The Go workflow separately
 * checks the matching revision under lock. This is not a trusted server-side
 * TeX evaluator and does not alter already published versions. */
export function assertQuestionMathApprovalReady(question: {
  id: string; currentVersion: number; pathCode?: string;
  learnerPresentation?: LearnerQuestionPresentation;
  version: {version:number; text:string; sourceMeta?:unknown; explanation?:string; hint?:string; solvingStrategy?:string};
  options: readonly {text:string}[];
}, expectedId: string, expectedVersion: number): void {
  if (question.id !== expectedId || question.currentVersion !== expectedVersion || question.version?.version !== expectedVersion) {
    throw Error('تغيّر الإصدار الحالي للسؤال. افتح أحدث إصدار وأعد المراجعة قبل الاعتماد.');
  }
  if (!question.pathCode?.trim()) throw Error('تعذر تحديد المسار المعتمد للسؤال؛ أعد تحميل التفاصيل قبل الاعتماد.');
  if (!Array.isArray(question.options) || question.options.length > 12 || typeof question.version.text !== 'string') {
    throw Error('لم يكتمل فحص محتوى الإصدار؛ أعد فتح السؤال قبل الاعتماد.');
  }
  const effective = pathPresentation(question.learnerPresentation, question.pathCode);
  const warnings = inspectAuthoringMath([{...question.version,options:question.options}], effective);
  if (warnings.length) {
    throw Error('لا يمكن الاعتماد من الواجهة قبل مراجعة الصيغ الرياضية:\n'+warnings.slice(0,5).map(authoringMathWarningLabel).join('\n'));
  }
}

/**
 * Each question gets its own bounded lint budget. Yield between questions so
 * a large import doesn't freeze the browser; stop if the draft changes.
 */
export async function inspectImportAuthoringMath(
  versions: readonly unknown[],
  isCurrent: () => boolean = () => true,
): Promise<MathAuthoringFieldWarning[] | null> {
  const warnings: MathAuthoringFieldWarning[] = [];
  for (let i = 0; i < Math.min(versions.length, 100); i++) {
    if (!isCurrent()) return null;
    const prefix = `سؤال ${i + 1} — `;
    const questionWarnings = inspectAuthoringMath([versions[i]]);
    warnings.push(...questionWarnings.map(w => ({...w, label: prefix + w.label})));
    // Yield to input/render tasks, not just the microtask queue.
    if (i + 1 < versions.length) await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  return isCurrent() ? warnings : null;
}

export function authoringMathWarningLabel(warning: MathAuthoringFieldWarning): string {
  const message = warning.warning === 'invalid_tex' ? 'صياغة LaTeX غير قابلة للتحليل؛ راجع المعاينة'
    : warning.warning === 'unsupported_rtl' ? 'تحتاج الصيغة مراجعة العرض العربي؛ الصيغة محفوظة دون تغيير، استخدم صيغة مدعومة أو LTR عند ملاءمته'
    : warning.warning === 'ambiguous_tex_argument' ? 'رقم في أس أو دليل سفلي أو جذر بلا تجميع واضح؛ ضع الأقواس المعقوفة لتحديد المقصود، مثل x^{-2} أو x^{12} أو x^{1}2'
    : warning.warning === 'unclosed_delimiter' ? 'علامة بداية أو نهاية المعادلة غير مكتملة'
    : 'لم يكتمل الفحص المحلي بسبب حد المعالجة؛ ليست نتيجة خطأ، راجع السؤال يدويًا';
  return `${warning.label}: ${message}`;
}

/** Never alter or silently reject legacy content; author must explicitly confirm
 * continuing with a draft when the syntax checker cannot certify it. */
export async function confirmAuthoringMathWarnings(
  warnings: readonly MathAuthoringFieldWarning[],
  askConfirm: (message: string) => Promise<boolean>,
): Promise<boolean> {
  const syntaxWarnings = warnings.filter(warning => warning.warning !== 'limit');
  if (!syntaxWarnings.length) return true;
  const summary = syntaxWarnings.slice(0,5).map(authoringMathWarningLabel).join('\n');
  const remainder = syntaxWarnings.length>5 ? `\nو${syntaxWarnings.length-5} تنبيهات أخرى.` : '';
  return askConfirm(`تنبيه قبل الحفظ: الصياغة الرياضية تحتاج مراجعة.\n${summary}${remainder}\n\nهل تريد متابعة حفظ المسودة دون اعتمادها؟`);
}
