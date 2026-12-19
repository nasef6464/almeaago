import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeQuestionHtml } from './questionHtml.ts';

// Samples copied in shape from published Yellow Book written questions:
// math is stored as LaTeX inside $...$ markers.
test('shared question display renders fraction, root and exponent as math, not raw LaTeX', () => {
  const html = normalizeQuestionHtml(
    'قيمة $\\frac{1}{2}$ و $\\sqrt{3}$ و $(a+b)^6$ هي:',
  );
  assert.match(html, /class="katex"/);
  assert.match(html, /mfrac/);
  assert.match(html, /sqrt/);
  // KaTeX keeps the TeX source in a hidden MathML annotation; the visible
  // markup must not contain raw LaTeX or $ markers.
  const visible = html.replace(/<annotation[\s\S]*?<\/annotation>/g, '');
  assert.doesNotMatch(visible, /\\frac|\\sqrt|\$\(/);
});

test('standalone slash fraction in a hint renders as a real fraction', () => {
  const html = normalizeQuestionHtml('هل يكافئ 2/5؟ والصيغة 0/0');
  assert.match(html, /mfrac/);
  const visible = html.replace(/<annotation[\s\S]*?<\/annotation>/g, '');
  assert.doesNotMatch(visible, /2\/5|0\/0/);
});

test('slash conversion does not corrupt decimal division or date chains', () => {
  const html = normalizeQuestionHtml('الناتج 5/2.5 والتاريخ 12/5/2026');
  assert.doesNotMatch(html, /mfrac/);
  assert.match(html, /5\/2\.5/);
  assert.match(html, /12\/5\/2026/);
});

test('shared question display keeps Arabic text and strips script markup', () => {
  const html = normalizeQuestionHtml('اختر <script>alert(1)</script> الإجابة $x^2$');
  assert.match(html, /اختر/);
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /class="katex"/);
});
