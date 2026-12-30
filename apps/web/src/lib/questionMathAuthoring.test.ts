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
 for(const source of ['$\\int_0^1 x^2\\,dx$']){
   assert.deepEqual(lintQuestionMathText(source,'rtl'),['unsupported_rtl'],source);
   assert.deepEqual(lintQuestionMathText(source,'ltr'),[],source);
 }
 assert.deepEqual(lintQuestionMathText('$\\frac{١}{$','rtl'),['invalid_tex']);
});

test('trust-denied KaTeX commands are not valid publishable formulas even when KaTeX returns markup',()=>{
 for(const formula of ['\\href{https://example.invalid}{x}','\\url{https://example.invalid}','\\includegraphics{a}','\\htmlClass{foo}{x}']){
   assert.deepEqual(lintQuestionMathText('$'+formula+'$','ltr'),['invalid_tex'],formula);
 }
 assert.deepEqual(lintQuestionMathText('$\\textcolor{red}{x}$','ltr'),[]);
});

test('scientific notation and explicit mixed direction share the lint boundary',()=>{
  const examples=[
    '$\\ce{2 H2 + O2 -> 2 H2O}$',
    '$\\ce{Na+ + Cl- <=> NaCl}$',
    '$\\pu{9.81 m/s2}$',
    '$\\almeaaLTR{\\int_0^1 x^2\\,dx}$',
    '$\\almeaaLTR{\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}}$',
    '$\\almeaaRTL{\\frac{س^{٢}}{\\sqrt{١٧}}}$',
  ];
  for(const example of examples)assert.deepEqual(lintQuestionMathText(example,'rtl'),[],example);
  assert.deepEqual(lintQuestionMathText('$\\almeaaLTR{\\frac{2}}$','rtl'),['invalid_tex']);
  assert.deepEqual(lintQuestionMathText('$\\almeaaLTR{1} + 2$','rtl'),['invalid_tex']);
});

test('ambiguous consecutive unbraced numeric LTR arguments require explicit grouping', () => {
  for (const formula of ['x^12','x_12','x^1.2','x^١٢','\\sqrt12','\\sqrt[3]12','\\sqrt[{3}]12','\\frac{x^12}{2}']) {
    assert.deepEqual(lintQuestionMathText(`$${formula}$`,'ltr'), ['ambiguous_tex_argument'], formula);
  }
  assert.deepEqual(lintQuestionMathText('$\\almeaaLTR{x^12}$','rtl'), ['ambiguous_tex_argument']);
  assert.deepEqual(lintQuestionMathText('$\\almeaaLTR{\\sqrt[3]12}$','rtl'), ['ambiguous_tex_argument']);
});

test('unambiguous TeX, literal prose, text groups and chemical or unit notation remain accepted', () => {
  for (const formula of ['x^{12}','x^{1}2','x_{12}','x_2+3','x^2+1','x^2 3','x^ab','\\sqrt{12}','\\sqrt[3]{12}','\\sqrt2+3','\\frac12','\\mathrm{H_2O}','\\text{value 12}','\\texttt{x\\_12}','\\verb|x^12|','\\operatorname{foo^12}','\\ce{C^12}','\\pu{m/s^12}','x^2 + \\ce{C^12}']) {
    assert.deepEqual(lintQuestionMathText(`$${formula}$`,'ltr'), [], formula);
  }
  assert.deepEqual(lintQuestionMathText('$$x^2 % ignore x^12\n+3$$','ltr'), []);
  assert.deepEqual(lintQuestionMathText('Literal examples x^12 and \\sqrt12 without math delimiters','ltr'), []);
  assert.deepEqual(lintQuestionMathText('$\\almeaaLTR{x^{12}}$','rtl'), []);
  assert.deepEqual(lintQuestionMathText('$\\almeaaRTL{س^١٢}$','ltr'), ['unsupported_rtl']);
  assert.deepEqual(lintQuestionMathText('$x^12+\\badCommand$','ltr'), ['invalid_tex']);
});

test('signed unbraced explicit scripts require grouping while plain powers and literal chemistry stay unchanged',()=>{
  for(const direction of ['rtl','ltr'] as const){
    for(const source of ['$٥^-٥$','$x_+2$','$x^\\pm 2$','$x^\\mp2$','$٥^−٥$']) assert.deepEqual(lintQuestionMathText(source,direction),['ambiguous_tex_argument'],source);
    for(const source of ['٥^-٥','$٥^{-٥}$','$x_{+2}$','$Cl^-$','$Na^+$','$\\ce{C^12}$','$\\pu{m/s^12}$']) assert.deepEqual(lintQuestionMathText(source,direction),[],source);
  }
  assert.deepEqual(lintQuestionMathText('$\\almeaaLTR{x^-2}$','rtl'),['ambiguous_tex_argument']);
  assert.deepEqual(lintQuestionMathText('$\\almeaaRTL{x^-2}$','ltr'),['ambiguous_tex_argument']);
  assert.deepEqual(lintQuestionMathText('$\\verb|x^-2|$','ltr'),[]);
  assert.deepEqual(lintQuestionMathText('$\\text{x^-2}$','rtl'),[]);
  assert.deepEqual(lintQuestionMathText('$x^{1}2$','ltr'),[]);
});
