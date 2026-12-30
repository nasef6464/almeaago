import { pathPresentation, resolveQuestionDirection, type LearnerQuestionPresentation } from '../../shared/questionPresentation.ts';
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

/** Match the exact learner convention; no duplicated path regex or LTR fallback. */
export function rowUsesRtlMath(row: AuditQuestionRow, assumeRtl = false): boolean {
  if (assumeRtl) return true;
  return rowPresentation(row)?.mathDirection === 'rtl';
}

function rowPresentation(row: AuditQuestionRow) {
  const mathDirection = row.learnerPresentation?.mathDirection;
  const presentation: LearnerQuestionPresentation | undefined = mathDirection === 'rtl' || mathDirection === 'ltr' ? { mathDirection } : undefined;
  const path = row.pathCode?.trim() || row.pathName?.trim() || row.path?.trim();
  return pathPresentation(presentation, path);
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
 * build each one requires review. Results are candidates for source-verified
 * correction, not permission to reverse stored text or force LTR.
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

/**
 * Identify only candidates, not erroneous questions. Coordinates and colon
 * ratios are semantically ambiguous in historical RTL data; never flip them.
 */
export function auditRowsForPlainRtlNotation(rows: readonly AuditQuestionRow[]): RtlMathAuditFinding[] {
  const findings: RtlMathAuditFinding[] = [];
  const number = String.raw`[-−+]?\p{Nd}+(?:[.٫]\p{Nd}+)?`;
  const candidate = new RegExp(String.raw`\(\s*${number}\s*[,،]\s*${number}\s*\)|${number}\s*:\s*${number}`, 'gu');
  rows.forEach((row,index) => {
    for (const [field,value] of rowFields(row)) {
      if (resolveQuestionDirection(value,rowPresentation(row)) === 'ltr') continue;
      for (const segment of splitMathSegments(value)) {
        if (segment.kind === 'math') continue;
        for (const match of segment.value.matchAll(candidate)) {
          findings.push({row:rowLabel(row,index),field,expression:match[0]});
        }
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
