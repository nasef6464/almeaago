import type { NumericStyle } from '../../../shared/questionPresentation';
export type QuestionPresentationPreset = {
  optionLabelStyle: 'arabic' | 'latin';
  mathDirection: 'ltr' | 'rtl';
  numericStyle?: NumericStyle;
};

type NamedCode = { code?: string; name?: string } | null | undefined;

const normalized = (value?: string) => (value || '').trim().toLowerCase();
const includesAny = (value: string, patterns: RegExp[]) => patterns.some((pattern) => pattern.test(value));

/**
 * Defaults for a new question/batch. A subject may override the preset per
 * question or import batch in the authoring UI; this only chooses the default.
 */
export function resolveQuestionPresentationDefaults(
  subject?: NamedCode,
  path?: NamedCode,
): QuestionPresentationPreset {
  const subjectText = normalized(subject?.name) + ' ' + normalized(subject?.code);
  const pathText = normalized(path?.name) + ' ' + normalized(path?.code);
  const qudurat = includesAny(pathText, [/qudrat/, /قدرات/, /qdr/]);
  const tahsili = includesAny(pathText, [/tahsili/, /تحصيلي/, /tah/]);
  const verbal = includesAny(subjectText, [/لفظي/, /verbal/, /vrb/]);
  const biology = includesAny(subjectText, [/أحياء/, /احياء/, /biology/, /bio/]);
  const chemistry = includesAny(subjectText, [/كيمياء/, /chemistry/, /chem/]);
  const physics = includesAny(subjectText, [/فيزياء/, /physics/, /phy/]);
  const math = includesAny(subjectText, [/رياضيات/, /mathematic/, /math/, /mth/]);
  const english = includesAny(subjectText, [/إنجليز/, /انجليز/, /english/, /(?:^|[-_\s])en(?:$|[-_\s])/]);
  const nafes = includesAny(pathText, [/نافس/, /nafes/]);

  // Owner rule: Qudurat (quantitative and verbal) is Arabic labels, RTL;
  // Tahsili in every subject is A B C D, LTR.
  if (tahsili) return { optionLabelStyle: 'latin', mathDirection: 'ltr' };
  if (qudurat || verbal) return { optionLabelStyle: 'arabic', mathDirection: 'rtl' };
  if (english && (math || physics)) return { optionLabelStyle: 'latin', mathDirection: 'ltr' };
  // Saudi Arabic mathematics, not all NAFES subjects or existing revisions.
  if (nafes && math && !english) return { optionLabelStyle: 'arabic', mathDirection: 'rtl' };
  return { optionLabelStyle: 'arabic', mathDirection: 'ltr' };
}

type UnknownRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Adds the batch presentation default to every import item that does not
 * already specify it. Explicit per-question values always win.
 */
export function applyQuestionPresentationDefaultsToImportItems(
  items: unknown[],
  preset: QuestionPresentationPreset,
): unknown[] {
  return items.map((item) => {
    if (!isRecord(item) || !isRecord(item.version)) return item;
    const sourceMeta = isRecord(item.version.sourceMeta) ? item.version.sourceMeta : {};
    const learnerPresentation = isRecord(sourceMeta.learnerPresentation)
      ? sourceMeta.learnerPresentation
      : {};
    return {
      ...item,
      version: {
        ...item.version,
        sourceMeta: {
          ...sourceMeta,
          learnerPresentation: { ...preset, ...learnerPresentation },
        },
      },
    };
  });
}
