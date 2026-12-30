import { recognizePathFamily, type NumericStyle } from '../../../shared/questionPresentation.ts';
export type QuestionPresentationPreset = {
  optionLabelStyle: 'arabic' | 'latin';
  mathDirection: 'ltr' | 'rtl';
  numericStyle?: NumericStyle;
};

type NamedCode = { code?: string; name?: string } | null | undefined;

const normalized = (value?: string) => (value || '').trim().toLowerCase().replace(/[\u064B-\u065F]/g, '');

/**
 * Defaults for a new question/batch. A subject may override the preset per
 * question or import batch in the authoring UI; this only chooses the default.
 */
export function resolveQuestionPresentationDefaults(
  subject?: NamedCode,
  path?: NamedCode,
): QuestionPresentationPreset {
  const subjectText = normalized(subject?.name) + ' ' + normalized(subject?.code);
  const codeFamily = recognizePathFamily(path?.code);
  const family = codeFamily ?? recognizePathFamily(path?.name);
  const verbal = /لفظي|(?:^|[\s_-])(verbal|vrb)(?:$|[\s_-])/.test(subjectText);
  const math = /رياضيات|(?:^|[\s_-])(math(?:ematics?)?|mth)(?:\d+[a-z]?)?(?:$|[\s_-])/.test(subjectText);
  const english = /[إا]نجليز|(?:^|[\s_-])(english|eng|en)(?:$|[\s_-])/.test(subjectText);

  // Explicit English metadata in a noncanonical coded path is authoritative
  // over a shared or translated display name. Known QDR/TAH codes remain fixed.
  if (path?.code?.trim() && !codeFamily && english) return { optionLabelStyle: 'latin', mathDirection: 'ltr' };
  // Canonical Qudurat and Tahsili paths own their presentation convention.
  if (family === 'tahsili') return { optionLabelStyle: 'latin', mathDirection: 'ltr' };
  if (family === 'qudurat') return { optionLabelStyle: 'arabic', mathDirection: 'rtl' };
  // Explicit English subject metadata also covers noncanonical paths, without
  // assuming what an unfamiliar path code such as GAT means.
  if (english) return { optionLabelStyle: 'latin', mathDirection: 'ltr' };
  if (verbal) return { optionLabelStyle: 'arabic', mathDirection: 'rtl' };
  // Saudi Arabic mathematics, not all NAFES subjects or existing revisions.
  if (family === 'nafes' && math) return { optionLabelStyle: 'arabic', mathDirection: 'rtl' };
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
