import assert from 'node:assert/strict';
import test from 'node:test';
import { auditRowsForRtlMathFallbacks, formatRtlMathAudit, rowUsesRtlMath } from './rtlMathAudit.ts';

test('finds the expressions that fall back out of the RTL renderer in a Qudurat row', () => {
  const findings = auditRowsForRtlMathFallbacks([
    {
      code: 'GEO-T023-Q09',
      text: 'أوجد قيمة $س^12$ ثم $\\sin(س)$',
      options: [{ text: '١' }, { text: '$\\frac12$' }],
      explanation: '$س^{12} + ١$',
      learnerPresentation: { mathDirection: 'rtl' },
    },
  ]);
  assert.deepEqual(findings, [
    { row: 'GEO-T023-Q09', field: 'text', expression: '$س^12$' },
    { row: 'GEO-T023-Q09', field: 'text', expression: '$\\sin(س)$' },
    { row: 'GEO-T023-Q09', field: 'option 2', expression: '$\\frac12$' },
  ]);
});

test('a row that renders with KaTeX is never reported, whatever its text holds', () => {
  const findings = auditRowsForRtlMathFallbacks([
    { code: 'TAH-1', text: 'Solve $x^12 + \\sin(x)$', pathCode: 'TAH', learnerPresentation: { mathDirection: 'ltr' } },
  ]);
  assert.deepEqual(findings, []);
});

test('the path decides when the stored presentation is missing, and unknown rows are skipped', () => {
  assert.equal(rowUsesRtlMath({ pathCode: 'QDR-QNT' }), true);
  assert.equal(rowUsesRtlMath({ pathName: 'القدرات' }), true);
  assert.equal(rowUsesRtlMath({ path: 'tahsili' }), false);
  assert.equal(rowUsesRtlMath({ learnerPresentation: { mathDirection: 'rtl' }, pathCode: 'TAH' }), true);
  assert.equal(rowUsesRtlMath({}), false);
  assert.equal(rowUsesRtlMath({}, true), true);

  const rows = [{ code: 'UNKNOWN-1', text: '$س^12$' }];
  assert.deepEqual(auditRowsForRtlMathFallbacks(rows), []);
  assert.equal(auditRowsForRtlMathFallbacks(rows, { assumeRtl: true }).length, 1);
});

test('a plain coordinate pair is not a LaTeX fallback and stays out of this report', () => {
  const findings = auditRowsForRtlMathFallbacks([
    { code: 'GEO-1', text: 'الإحداثي (-١٠ ، ٥) يمثل ..........', learnerPresentation: { mathDirection: 'rtl' } },
  ]);
  assert.deepEqual(findings, []);
});

test('the text report groups expressions by row and says so when nothing matches', () => {
  const report = formatRtlMathAudit([
    { row: 'A', field: 'text', expression: '$س^12$' },
    { row: 'A', field: 'hint', expression: '$\\log_{٢}٨$' },
  ]);
  assert.match(report, /^1 row\(s\), 2 expression\(s\):/);
  assert.match(report, /A: text \$س\^12\$ \| hint/);
  assert.equal(formatRtlMathAudit([]), 'No stored expression falls back out of the RTL renderer.');
});
