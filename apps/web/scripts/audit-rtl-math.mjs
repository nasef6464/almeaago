#!/usr/bin/env node
/**
 * Reports exported question rows whose stored math would fall back out of the
 * RTL renderer (the expressions that show the "needs direction review" notice
 * on builds before the LTR fallback, and render as LTR math after it).
 *
 * Usage:
 *   node --experimental-strip-types scripts/audit-rtl-math.mjs rows.json
 *   node --experimental-strip-types scripts/audit-rtl-math.mjs rows.ndjson --rtl
 *   node --experimental-strip-types scripts/audit-rtl-math.mjs rows.json --json
 *
 * The file may be a JSON array, a JSON object with a rows/items/questions
 * array, or NDJSON (one row per line). Each row may carry code/questionCode/id,
 * text, passage, options (strings or {text}), explanation, hint,
 * solvingStrategy, learnerPresentation.mathDirection, and pathCode/pathName.
 * Rows are treated as RTL when they say mathDirection:"rtl" or their path is
 * Qudurat; pass --rtl to check every row regardless.
 */
import { readFileSync } from 'node:fs';
import { auditRowsForRtlMathFallbacks, formatRtlMathAudit } from '../src/lib/rtlMath/rtlMathAudit.ts';

const [file, ...flags] = process.argv.slice(2);
if (!file) {
  console.error('Usage: node --experimental-strip-types scripts/audit-rtl-math.mjs <rows.json|rows.ndjson> [--rtl] [--json]');
  process.exit(2);
}

function readRows(path) {
  const text = readFileSync(path, 'utf8').trim();
  if (!text) return [];
  if (text.startsWith('[') || text.startsWith('{')) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') {
      for (const key of ['rows', 'items', 'questions', 'data']) {
        if (Array.isArray(parsed[key])) return parsed[key];
      }
      return [parsed];
    }
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

const rows = readRows(file);
const findings = auditRowsForRtlMathFallbacks(rows, { assumeRtl: flags.includes('--rtl') });

if (flags.includes('--json')) {
  process.stdout.write(`${JSON.stringify({ rowsScanned: rows.length, findings }, null, 2)}\n`);
} else {
  process.stdout.write(`Scanned ${rows.length} row(s).\n${formatRtlMathAudit(findings)}\n`);
}
process.exit(findings.length ? 1 : 0);
