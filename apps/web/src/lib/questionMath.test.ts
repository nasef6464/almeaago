import assert from 'node:assert/strict';
import test from 'node:test';
import { splitMathSegments, splitQuestionText } from './questionMath.ts';

test('legacy dollar delimiters tokenize inline and display math without touching plain text', () => {
  const segments = splitQuestionText('قيمة $\\frac{1}{2}$ و $\\sqrt{3}$ و $(a+b)^6$');
  assert.deepEqual(segments.filter((item) => item.kind === 'math').map((item) => item.value), [
    '\\frac{1}{2}',
    '\\sqrt{3}',
    '(a+b)^6',
  ]);
  assert.equal(segments.filter((item) => item.kind === 'math').every((item) => !item.display), true);
});

test('backslash delimiters are supported for both inline and display math', () => {
  const inline = splitMathSegments('قيمة \\(x^2+1\\) هنا');
  assert.deepEqual(inline, [
    { kind: 'text', value: 'قيمة ' },
    { kind: 'math', value: 'x^2+1', display: false, raw: '\\(x^2+1\\)' },
    { kind: 'text', value: ' هنا' },
  ]);
  const display = splitMathSegments('$$a^2$$ and \\[b^2\\]');
  assert.deepEqual(display.filter((item) => item.kind === 'math').map((item) => item.display), [true, true]);
});

test('slash fractions become math but decimals and date chains stay text', () => {
  const fractions = splitQuestionText('هل يكافئ 2/5؟ والصيغة 0/0');
  assert.deepEqual(fractions.filter((item) => item.kind === 'math').map((item) => item.value), [
    '\\frac{2}{5}',
    '\\frac{0}{0}',
  ]);
  const safe = splitQuestionText('الناتج 5/2.5 والتاريخ 12/5/2026');
  assert.equal(safe.some((item) => item.kind === 'math'), false);
  assert.equal(safe.map((item) => item.value).join(''), 'الناتج 5/2.5 والتاريخ 12/5/2026');
});

test('escaped dollar signs stay literal and math tokens round-trip their source', () => {
  const literal = splitMathSegments('السعر \\$5 فقط');
  assert.equal(literal.some((item) => item.kind === 'math'), false);
  const mixed = splitQuestionText('السعر \\$5 والجواب $x^2$');
  assert.equal(mixed.filter((item) => item.kind === 'math').length, 1);
  assert.equal(mixed.map((item) => (item.kind === 'math' ? item.raw : item.value)).join(''), 'السعر \\$5 والجواب $x^2$');
});
