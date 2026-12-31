import assert from 'node:assert/strict';
import test from 'node:test';
import { editableQuestionSource, protectLatexForHtmlSanitizer, splitMathSegments, splitQuestionText } from './questionMath.ts';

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

test('triple-dollar and even-backslash-terminated delimiters parse cleanly', () => {
  const triple = splitMathSegments('$$$x$$$');
  assert.deepEqual(triple, [
    { kind: 'text', value: '$' },
    { kind: 'math', value: 'x', display: true, raw: '$$x$$' },
    { kind: 'text', value: '$' },
  ]);
  const dispBackslash = splitMathSegments('$$a \\\\$$');
  assert.deepEqual(dispBackslash, [
    { kind: 'math', value: 'a \\\\', display: true, raw: '$$a \\\\$$' },
  ]);
  const inlineBackslash = splitMathSegments('$a \\\\$');
  assert.deepEqual(inlineBackslash, [
    { kind: 'math', value: 'a \\\\', display: false, raw: '$a \\\\$' },
  ]);
});

test('LaTeX pre-protection escapes comparison signs and matrix ampersands inside math only', () => {
  const input = 'إذا كان س < 5 و س > 2 و $a<b$ و $c>d$ و $\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$';
  const got = protectLatexForHtmlSanitizer(input);
  assert.ok(got.includes('إذا كان س < 5 و س > 2'), 'plain comparisons stay outside math HTML protection');
  assert.ok(got.includes('$a&lt;b$'));
  assert.ok(got.includes('$c&gt;d$'));
  assert.ok(got.includes('$\\begin{pmatrix} 1 &amp; 2 \\\\ 3 &amp; 4 \\end{pmatrix}$'));
});

test('LaTeX pre-protection turns markup inside math delimiters into inert text', () => {
  const got = protectLatexForHtmlSanitizer('$<script>window.x=1</script>$ و $<img src=x onerror=window.x=2>$');
  assert.equal(got.includes('<script'), false);
  assert.equal(got.includes('<img'), false);
  assert.ok(got.includes('&lt;script&gt;'));
  assert.ok(got.includes('onerror=window.x=2')); // still text, not an attribute
});


test('LaTeX pre-protection leaves stored entities intact instead of double-escaping them', () => {
  const compare = '$a&lt;b$ و $c&gt;d$';
  assert.equal(protectLatexForHtmlSanitizer(compare), compare);
  const matrix = '$\\begin{pmatrix} 1 &amp; 2 \\\\ 3 &amp; 4 \\end{pmatrix}$';
  assert.equal(protectLatexForHtmlSanitizer(matrix), matrix);
  assert.equal(protectLatexForHtmlSanitizer('$a & b$'), '$a &amp; b$');
});

test('Go-escaped prime entities in math are not double-escaped', () => {
  for (const entity of ['&#39;', '&#x27;', '&#X027;', '&#00039;', '&apos;']) {
    const stored = `الشرح \\(f${entity}(x)\\) و \\(a&lt;b\\).`;
    assert.equal(protectLatexForHtmlSanitizer(stored), stored);
  }
  assert.equal(protectLatexForHtmlSanitizer('$a &# b$'), '$a &amp;# b$');
  assert.equal(protectLatexForHtmlSanitizer('$f&amp;#39;$'), '$f&amp;#39;$');
});

test('RTL slash fractions preserve Arabic-Indic and Eastern Arabic digits', () => {
  const input = 'القيمة ٥/٣ أو ۵/۳؟';
  const segments = splitQuestionText(input, 'rtl');
  assert.deepEqual(segments.filter((item) => item.kind === 'math').map((item) => item.value), [
    '\\frac{٥}{٣}', '\\frac{۵}{۳}',
  ]);
});

test('mixed digit runs stay literal rather than guessing a fraction or converting its ASCII suffix', () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    for (const input of ['٥2/3', '5/٢3', '٢5/٣', '۵2/3']) {
      assert.deepEqual(splitQuestionText(input, direction), [{ kind: 'text', value: input }]);
    }
  }
});

test('a bare RTL radical wraps one simple radicand without swallowing neighboring prose', () => {
  assert.deepEqual(splitQuestionText('إذا كان √س ثم √١٢.', 'rtl'), [
    { kind: 'text', value: 'إذا كان ' },
    { kind: 'math', value: '\\sqrt{س}', display: false, raw: '√س' },
    { kind: 'text', value: ' ثم ' },
    { kind: 'math', value: '\\sqrt{١٢}', display: false, raw: '√١٢' },
    { kind: 'text', value: '.' },
  ]);
});

test('standalone Latin arrow sequences tokenize as one verbatim isolate in either math direction', () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    assert.deepEqual(splitQuestionText('رتّب A → C→E →G ثم أجب', direction), [
      { kind: 'text', value: 'رتّب ' },
      { kind: 'ltr-sequence', value: 'A → C→E →G' },
      { kind: 'text', value: ' ثم أجب' },
    ]);
  }
});

test('plain math recognition does not reinterpret dates, decimals, word fragments or ambiguous radicals', () => {
  const input = '١٢/٥/٢٠٢٦ ١٫٢/٣ ١/٢٫٣ 1.2/3 1/2.3 ١/٢٬٣ ١٢٣٤/٥ س2/3 2/3س √(س+١) √س^2 √سلام ABC→D no→yes';
  assert.deepEqual(splitQuestionText(input, 'rtl'), [{ kind: 'text', value: input }]);
});

test('explicit math delimiters retain priority over the plain notation rules', () => {
  const raw = '$\\sqrt{س+١}+٥/٣+A→C$';
  assert.deepEqual(splitQuestionText(raw, 'rtl'), [
    { kind: 'math', value: raw.slice(1, -1), display: false, raw },
  ]);
  assert.deepEqual(splitQuestionText('√س ٥/٣', 'ltr'), [{ kind: 'text', value: '√س ٥/٣' }]);
});

test('ambiguous slash notation following a bare radical stays entirely literal', () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    for (const input of ['√١/٢', '√1/2', '√ ١/٢', '√ 1/2', '√١ / ٢', '√1 / 2', '√س/٢']) {
      assert.deepEqual(splitQuestionText(input, direction), [{ kind: 'text', value: input }], input);
    }
  }
});

test('a slash fraction must use one digit family across both operands', () => {
  const input = 'النص ٥/3 أو 5/٣ أو ۵/٣';
  for (const direction of ['ltr', 'rtl'] as const) {
    assert.deepEqual(splitQuestionText(input, direction), [{ kind: 'text', value: input }]);
  }
});

test('standalone individually isolated Latin labels render as one LTR arrow sequence', () => {
  const plain = 'A → C → E → G';
  const stored = plain.replace(/[A-Z]/g, (label) => `\u2066${label}\u2069`);
  for (const direction of ['ltr', 'rtl'] as const) {
    const expected = [{ kind: 'ltr-sequence', value: plain }];
    assert.deepEqual(splitQuestionText(stored, direction), expected);
    assert.deepEqual(splitQuestionText(plain, direction), expected);
    assert.deepEqual(splitQuestionText(` ${stored}\t`, direction), [
      { kind: 'text', value: ' ' }, ...expected, { kind: 'text', value: '\t' },
    ]);
  }
});

test('unrelated isolates, mixed and incomplete chains stay untouched', () => {
  const a = '\u2066A\u2069';
  const b = '\u2066B\u2069';
  for (const value of [a, `${a} → B`, `${a} → ${b} →`, `→ ${a} → ${b}`,
    `نص ${a} → ${b}`, `${a} → ${b}\n`, `${a} → \u2067B\u2069`, '\u206630 s\u2069']) {
    assert.deepEqual(splitQuestionText(value, 'rtl'), [{ kind: 'text', value }], value);
  }
});

test('incomplete plain one-letter comparators and quoted math remain literal through the safe sanitizer boundary', () => {
  for (const [input, expected] of [['a<b','a&lt;b'],['a <b','a &lt;b'],['a<b²','a&lt;b²'],['a <b₃','a &lt;b₃'],['𝑥<b','𝑥&lt;b'],['س <b′','س &lt;b′'],['<p>a <b²</p>','<p>a &lt;b²</p>'],['x<y, z>q','x&lt;y, z>q'],['<p>a<b</p>','<p>a&lt;b</p>'],['a<b<script>x</script>','a&lt;b<script>x</script>']]) {
    assert.equal(protectLatexForHtmlSanitizer(input),expected);
  }
  for (const raw of ['<p title="a<b">x<b>y</b></p>','<script>alert(1)</script>','a<b class="x">y</b>']) assert.equal(protectLatexForHtmlSanitizer(raw),raw);
  for (const entity of ['&#34;','&#x22;','&#X022;','&#00034;','&quot;','&QUOT;']) {
    const text = '$\\text{'+entity+'abc'+entity+'}$';
    assert.equal(protectLatexForHtmlSanitizer(text),text);
  }
});
test('staff source displays math quotes/comparators without globally decoding rich or escaped tag-shaped HTML', () => {
  assert.equal(editableQuestionSource('س &lt; ٥ و $\\text{&#34;abc&#34;}$'),'س < ٥ و $\\text{"abc"}$');
  for (const raw of ['a<b', 'a <b', 'a<b²', 'a <b₃', '𝑥<b', 'س <b′']) assert.equal(editableQuestionSource(raw.replace('<', '&lt;')),raw);
  assert.equal(editableQuestionSource('f&#39;(x) و &#34;نص&#34;'),"f'(x) و \"نص\"");
  for (const text of ['&lt;script&gt;alert(1)&lt;/script&gt;', '<p>س &lt; ٥</p>', '&amp;lt;script&amp;gt;', '$\\text{&amp;#34;abc&amp;#34;}$']) assert.equal(editableQuestionSource(text),text);
});

test('simple LTR comparisons stay isolated while decimal overlines and lone signs work in both modes', () => {
  for (const value of ['س < −٦', '٦ > س > −٤', 'س ≤ −٦', 'س ≥ ٥', '-٤', '−٤', 'x > -5']) {
    assert.deepEqual(splitQuestionText(value, 'ltr'), [{ kind: 'ltr-notation', value }]);
    assert.deepEqual(splitQuestionText(value, 'rtl'), [{ kind: 'text', value }]);
  }
  const value = '٠,٠٥̅';
  assert.deepEqual(splitQuestionText(value, 'ltr'), [{ kind: 'repeating-decimal', value }]);
  assert.deepEqual(splitQuestionText(value, 'rtl'), [{ kind: 'repeating-decimal', value }]);
});

test('ambiguous formulas, dates and words stay literal rather than changing part of the expression', () => {
  for (const value of ['2026-12-29', 'س + ١ < ٦', 'س < ٦ + ١', 'س < ٦/٣', 'كلام - ٤', '١-٤', 'abc < ٣']) {
    assert.deepEqual(splitQuestionText(value, 'ltr'), [{ kind: 'text', value }], value);
  }
});

test('literal comparator choices are not mirrored', () => {
  for (const direction of ['rtl','ltr'] as const) for (const value of ['<','>','≤','≥']) assert.deepEqual(splitQuestionText(value,direction),[{kind:'ltr-notation',value}]);
});

test('plain isolated keyboard powers display grouped exponents without editing authored source', () => {
  for(const direction of ['rtl','ltr'] as const){
    for(const [raw,tex] of [['٥^-٥','٥^{-٥}'],['س^(−١)','س^{−١}'],['3^12','3^{12}'],['x^+2','x^{+2}'],['٣^٢','٣^{٢}'],['۵^{−۲}','۵^{−۲}'],['5^-2','5^{-2}']]){
      assert.deepEqual(splitQuestionText(raw,direction),[{kind:'math',value:tex,display:false,raw}],raw);
    }
    const sentence='في المثال ٥^-٥ فقط';
    assert.deepEqual(splitQuestionText(sentence,direction),[{kind:'text',value:'في المثال '},{kind:'math',value:'٥^{-٥}',display:false,raw:'٥^-٥'},{kind:'text',value:' فقط'}]);
    for(const raw of ['٥^-٥^٢','√س^2','5^2/3','1/2^3','1/2 ^3','1/2 _3','5^2x','ـس^1','1,5^2','x^2 × 3','x^2÷3','5^2≠25','5^2 _3','١2^3','1/2/2026^2','2026-12-29','10 m^2','12 cm^2','5^2 m','5^2°C','\\sqrt{٥^-٥}','\\x^2','x^2 3','3 x^2','٥^٢٫٣']) {
      assert.deepEqual(splitQuestionText(raw,direction),[{kind:'text',value:raw}],raw);
    }
  }
});
