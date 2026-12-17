import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizePastedQuestionText,
  normalizeWordPlainText,
  wrapBareSupSubWithMath,
} from './wordPasteNormalize.ts';

test('wrapBareSupSubWithMath wraps Word superscripts/subscripts without double-wrapping existing LaTeX', () => {
  assert.equal(wrapBareSupSubWithMath('قيمة س^{2} + H_{2}O تساوي'), 'قيمة $س^{2}$ + $H_{2}O$ تساوي');
  assert.equal(wrapBareSupSubWithMath('المعادلة $x^{2} + 1$ و y^{3}'), 'المعادلة $x^{2} + 1$ و $y^{3}$');
});

test('normalizeWordPlainText cleans non-breaking spaces and excessive newlines', () => {
  const raw = 'إذا كان\u00a0\u00a0س = 5\r\n\r\n\r\nفأوجد قيمة س   ';
  assert.equal(normalizeWordPlainText(raw), 'إذا كان س = 5\n\nفأوجد قيمة س');
});

test('normalizePastedQuestionText preserves plain text equations and both Arabic-Indic and ASCII digits', () => {
  const plain = 'احسب السرعة بوحدة m/s² عندما $v = \\frac{d}{t}$ والناتج ٢٥ أو 25';
  assert.equal(normalizePastedQuestionText(plain), plain);
  assert.equal(wrapBareSupSubWithMath('س^{٢} + 10^{3}'), '$س^{٢}$ + $10^{3}$');
});
