import assert from 'node:assert/strict';
import test from 'node:test';
import { lintQuestionMathText } from './questionMathAuthoring.ts';

test('valid explicit LaTeX and ordinary Unicode chemistry/math are not flagged', () => {
  for (const text of [
    'المعادلة $\\frac{٢}{٥}$ و $\\sqrt{س}$',
    'H₂O + CO₂ → H₂CO₃',
    'الناتج ٥/٣ و √س و ٣²',
    'قيمة \\(x^2+1\\)',
    '$\\mathrm{H_2O} + \\mathrm{CO_2}$',
    'السعر $5 فقط',
    'السعر \\$5',
    '$$a&lt;b$$',
    '$\\begin{pmatrix} 1 &amp; 2 \\\\ 3 &amp; 4 \\end{pmatrix}$',
  ]) assert.deepEqual(lintQuestionMathText(text), [], text);
});

test('invalid TeX and explicit unclosed delimiters yield only advisory errors', () => {
  assert.deepEqual(lintQuestionMathText('قيمة $\\frac{1}{$'), ['invalid_tex']);
  assert.deepEqual(lintQuestionMathText('$$x^2'), ['unclosed_delimiter']);
  assert.deepEqual(lintQuestionMathText('القيمة \\(x^2'), ['unclosed_delimiter']);
  assert.deepEqual(lintQuestionMathText('القيمة $\\sqrt{2}'), ['unclosed_delimiter']);
  assert.deepEqual(lintQuestionMathText('القيمة $x^{2'), ['unclosed_delimiter']);
  assert.deepEqual(lintQuestionMathText('$x^2$ و $\\badcommand{x}$'), ['invalid_tex']);
});

test('very large inputs and expressions are bounded and reported as unverified', () => {
  assert.deepEqual(lintQuestionMathText('$'+'x'.repeat(2500)+'$'), ['limit']);
  assert.deepEqual(lintQuestionMathText('x'.repeat(21000)), ['limit']);
  assert.deepEqual(lintQuestionMathText(Array.from({length:31},()=>'$x$').join(' ')), ['limit']);
});

test('authoring checks report field labels and bounded local batch work without changing content', async () => {
  const { lintQuestionMathFields } = await import('./questionMathAuthoring.ts');
  const fields = [
    { label: 'سؤال 1', value: '$x^2$' },
    { label: 'اختيار 2', value: '$\\frac{1}{$' },
    { label: 'شرح 3', value: 'CO₂ ⇌ H₂O' },
  ];
  assert.deepEqual(lintQuestionMathFields(fields), [{label:'اختيار 2', warning:'invalid_tex'}]);
  assert.equal(fields[1].value, '$\\frac{1}{$');
  const many = Array.from({length: 250}, (_,index) => ({label:String(index+1), value:'$x$'}));
  assert.deepEqual(lintQuestionMathFields(many).map(x=>x.warning), ['limit']);
});

test('renderer-aware syntax gate distinguishes advanced RTL notation from valid LTR and malformed TeX',()=>{
 for(const source of ['$٢٣\\frac{٣}{٤}$','$٣^{٥}$','$س < −٦$','$\\overleftarrow{\\text{س ص}}$','$\\text{جا}(س)$','$\\angle أ ب ج = ٦٠^{\\circ}$']){
   assert.deepEqual(lintQuestionMathText(source,'rtl'),[],source);
 }
 for(const source of ['$\\int_0^1 x^2\\,dx$','$\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$']){
   assert.deepEqual(lintQuestionMathText(source,'rtl'),['unsupported_rtl'],source);
   assert.deepEqual(lintQuestionMathText(source,'ltr'),[],source);
 }
 assert.deepEqual(lintQuestionMathText('$\\frac{١}{$','rtl'),['invalid_tex']);
});
