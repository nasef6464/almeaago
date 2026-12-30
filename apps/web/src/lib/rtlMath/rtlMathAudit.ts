import { splitMathSegments } from '../questionMath.ts';
import { isRtlLatexSupported } from './arabicRtlMath.ts';

/** One exported question row, as the content lanes hand them over. */
export interface AuditQuestionRow {
  code?: string;
  questionCode?: string;
  id?: string;
  text?: string | null;
  passage?: string | null;
  options?: Array<string | { text?: string | null }> | null;
  explanation?: string | null;
  hint?: string | null;
  solvingStrategy?: string | null;
  learnerPresentation?: { mathDirection?: string | null } | null;
  pathCode?: string | null;
  pathName?: string | null;
  path?: string | null;
}

export interface RtlMathAuditFinding {
  row: string;
  field: string;
  expression: string;
}

const QUDURAT_PATH = /(^|[\s_-])(qudrat|qudurat|qdr)([\s_-]|$)/i;
const QUDURAT_ARABIC = /قدرات/;

/**
 * A row renders through the RTL math renderer when its stored presentation says
 * rtl or when its path is Qudurat, mirroring shared/questionPresentation.ts.
 * Anything else is LTR KaTeX and can never reach the RTL review notice.
 */
export function rowUsesRtlMath(row: AuditQuestionRow, assumeRtl = false): boolean {
  if (assumeRtl) return true;
  if (row.learnerPresentation?.mathDirection === 'rtl') return true;
  const path = `${row.pathCode ?? ''} ${row.pathName ?? ''} ${row.path ?? ''}`.trim();
  return QUDURAT_PATH.test(path) || QUDURAT_ARABIC.test(path);
}

function rowLabel(row: AuditQuestionRow, index: number): string {
  return row.code || row.questionCode || row.id || `row-${index + 1}`;
}

function rowFields(row: AuditQuestionRow): Array<[string, string]> {
  const fields: Array<[string, string]> = [];
  const push = (name: string, value?: string | null) => {
    if (typeof value === 'string' && value.trim()) fields.push([name, value]);
  };
  push('text', row.text);
  push('passage', row.passage);
  (row.options ?? []).forEach((option, index) => {
    push(`option ${index + 1}`, typeof option === 'string' ? option : option?.text);
  });
  push('explanation', row.explanation);
  push('hint', row.hint);
  push('solvingStrategy', row.solvingStrategy);
  return fields;
}

/**
 * Every stored expression that the RTL renderer cannot parse. On the current
 * build each one shows the "needs direction review" notice to the student; with
 * the LTR fallback in questionHtml.ts they render as ordinary LTR math instead,
 * so the same list is the authoring to-do for direction-faithful formulas.
 */
export function auditRowsForRtlMathFallbacks(
  rows: readonly AuditQuestionRow[],
  options: { assumeRtl?: boolean } = {},
): RtlMathAuditFinding[] {
  const findings: RtlMathAuditFinding[] = [];
  rows.forEach((row, index) => {
    if (!rowUsesRtlMath(row, options.assumeRtl === true)) return;
    const label = rowLabel(row, index);
    for (const [field, value] of rowFields(row)) {
      for (const segment of splitMathSegments(value)) {
        if (segment.kind !== 'math') continue;
        if (isRtlLatexSupported(segment.value)) continue;
        findings.push({ row: label, field, expression: segment.raw });
      }
    }
  });
  return findings;
}

/** Compact text report: one line per affected row, expressions grouped. */
export function formatRtlMathAudit(findings: readonly RtlMathAuditFinding[]): string {
  if (!findings.length) return 'No stored expression falls back out of the RTL renderer.';
  const byRow = new Map<string, RtlMathAuditFinding[]>();
  for (const finding of findings) {
    const list = byRow.get(finding.row) ?? [];
    list.push(finding);
    byRow.set(finding.row, list);
  }
  const lines = [`${byRow.size} row(s), ${findings.length} expression(s):`];
  for (const [row, list] of byRow) {
    lines.push(`${row}: ${list.map((item) => `${item.field} ${item.expression}`).join(' | ')}`);
  }
  return lines.join('\n');
}
