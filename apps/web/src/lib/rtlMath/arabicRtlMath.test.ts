import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDigitsForRtl, renderRtlLatexExpression, renderRtlMathText } from './arabicRtlMath.ts';

test('renders simple and compound fractions without inverting numerator and denominator', () => {
  const simple = renderRtlLatexExpression('\\frac{5}{3}');
  const numIdx = simple.indexOf('almeaa-rtl-frac-num');
  const denIdx = simple.indexOf('almeaa-rtl-frac-den');
  assert.ok(numIdx > 0 && denIdx > numIdx);
  assert.match(simple, /almeaa-rtl-frac-num">.*?>5<\/span><\/span>/);
  assert.match(simple, /almeaa-rtl-frac-den">.*?>3<\/span><\/span>/);

  const compound = renderRtlLatexExpression('\\frac{1}{2} + \\frac{1}{3}');
  const firstDen = compound.indexOf('>2<');
  const opPlus = compound.indexOf('>+</span>');
  const secondNum = compound.indexOf('>1<', opPlus);
  assert.ok(firstDen > 0 && opPlus > firstDen && secondNum > opPlus);

  const arabicFrac = renderRtlLatexExpression('\\frac{س + 1}{2}');
  assert.match(arabicFrac, />س</);
  assert.match(arabicFrac, />1</);
  assert.match(arabicFrac, />2</);
});

test('renders square roots, nth roots, and roots over fractions with RTL left-opening SVG', () => {
  const sq = renderRtlLatexExpression('\\sqrt{س + 1}');
  assert.match(sq, /class="almeaa-rtl-sqrt"/);
  assert.match(sq, /class="almeaa-rtl-sqrt-sign".*vector-effect="non-scaling-stroke"/);
  assert.ok(sq.indexOf('almeaa-rtl-sqrt-sign') < sq.indexOf('almeaa-rtl-sqrt-body'));

  const cube = renderRtlLatexExpression('\\sqrt[3]{27}');
  assert.match(cube, /class="almeaa-rtl-sqrt-index">.*?>3</);
  assert.match(cube, /class="almeaa-rtl-sqrt-body">.*?>27</);

  const overFrac = renderRtlLatexExpression('\\sqrt{\\frac{9}{16}}');
  assert.match(overFrac, /class="almeaa-rtl-sqrt-body">.*almeaa-rtl-frac/);
  assert.match(overFrac, />9</);
  assert.match(overFrac, />16</);
});

test('renders exponents, subscripts, absolute value, and inequalities cleanly', () => {
  const poly = renderRtlLatexExpression('س^2 + 2س - 3');
  assert.match(poly, /class="almeaa-rtl-sup">.*?>2</);
  assert.match(poly, /<span class="almeaa-rtl-num" dir="ltr">2<\/span><span class="almeaa-rtl-ident">س<\/span>/);

  const parenPow = renderRtlLatexExpression('(س + ص)^2');
  assert.match(parenPow, /class="almeaa-rtl-paren">.*almeaa-rtl-sup.*?>2</);

  const absExpr = renderRtlLatexExpression('|س - 4|');
  assert.match(absExpr, /class="almeaa-rtl-abs">.*?>س<.*>-<.*>4</);

  const ineqLt = renderRtlLatexExpression('س < 5');
  assert.match(ineqLt, /class="almeaa-rtl-op">&lt;<\/span>/);
  assert.doesNotMatch(ineqLt, /<5|< 5/);
  assert.equal(renderRtlLatexExpression('س \\lt 5'), ineqLt);
  assert.equal(renderRtlLatexExpression('س \\gt 5'), renderRtlLatexExpression('س > 5'));


  const ops = renderRtlLatexExpression('س \\ge 3 \\times 4 \\div 2 \\pm 1 \\neq 0');
  for (const sym of ['≥', '×', '÷', '±', '≠']) {
    assert.ok(ops.includes(sym), `Missing operator ${sym}`);
  }
});

test('supports Arabic-Indic and Western digit modes and preserves prose inequalities without XSS', () => {
  assert.equal(formatDigitsForRtl('3.5 + 27', 'arabic-indic'), '٣٫٥ + ٢٧');
  assert.equal(formatDigitsForRtl('٣٫٥ + ٢٧', 'western'), '3.5 + 27');

  const indicExpr = renderRtlLatexExpression('\\frac{5}{3} + 12.5', { digits: 'arabic-indic' });
  assert.match(indicExpr, />٥</);
  assert.match(indicExpr, />٣</);
  assert.match(indicExpr, />١٢٫٥</);

  const proseAndXss = renderRtlMathText(
    'إذا كان س < 5 و ص > 2 وكان $x + y = 7$ <img src=x onerror="window.xss=1"><script>alert(1)</script>',
  );
  assert.match(proseAndXss, /س &lt; 5 و ص &gt; 2/);
  assert.doesNotMatch(proseAndXss, /<img\b|<script\b/i);
  const tags = proseAndXss.match(/<[^>]+>/g) ?? [];
  assert.ok(tags.every((tag) => !/\sonerror\s*=/i.test(tag)), 'onerror must never become a live HTML attribute');
  assert.match(proseAndXss, /&lt;img src=x onerror=&quot;window\.xss=1&quot;&gt;/);
  assert.match(proseAndXss, /dir="rtl"/);
});

test('canonical Arabic geometry decorations and standalone comparator choices preserve meaning', () => {
  for (const command of ['overline','overleftarrow','overrightarrow','overleftrightarrow']) {
    const html=renderRtlLatexExpression('\\'+command+'{\\text{س ص}}');
    assert.match(html,new RegExp('almeaa-rtl-decoration--'+command));
    assert.match(html,/>س ص</);
  }
  const unknown=renderRtlLatexExpression('\\overleftarrow{\\text{<img src=x onerror=1>}}');
  assert.doesNotMatch(unknown,/<img\b/);
  assert.match(renderRtlLatexExpression('>'),/<bdi class="question-ltr-notation" dir="ltr">&gt;<\/bdi>/);
  assert.match(renderRtlLatexExpression('س > ٣'),/almeaa-rtl-op">&gt;/);
});

test('supported RTL operator commands retain symbols; unsupported and malformed source is not silently reinterpreted', () => {
 const html = renderRtlLatexExpression('س \\in \\{1,2\\}, \\angle A \\cong \\angle B, \\theta \\neq \\pi');
 for (const symbol of ['∈','∠','≅','θ','≠','π']) assert.ok(html.includes(symbol));
 for (const input of ['\\sin(س)', '\\begin{matrix}1&2\\end{pmatrix}', '\\frac{1}', 'س^2^3', '[1,2)', '\\unknown{<img src=x onerror=1>}']) {
   const result=renderRtlLatexExpression(input);
   assert.match(result,/almeaa-rtl-math-unsupported/);
   assert.ok(result.includes('صيغة رياضية تحتاج مراجعة الاتجاه'));
   assert.doesNotMatch(result,/<img\b/);
 }
});

test('command lookup rejects inherited names and preserves composition versus degree meaning',()=>{
  for(const command of ['\\constructor','\\toString','\\hasOwnProperty']){
    assert.match(renderRtlLatexExpression(command),/almeaa-rtl-math-unsupported/);
  }
  assert.match(renderRtlLatexExpression('د\\circ هـ'),/∘/);
  assert.match(renderRtlLatexExpression('٦٠^{\\degree}'),/°/);
});

test('ambiguous unbraced multi-token arguments and nested text commands require review',()=>{
  for(const source of ['س^12','س^١٢','س^(س+١)','\\frac12','\\sqrt٢٣','\\text{نص \\sqrt{x}}']){
    assert.match(renderRtlLatexExpression(source),/almeaa-rtl-math-unsupported/,source);
  }
  assert.doesNotMatch(renderRtlLatexExpression('س^{١٢}'),/unsupported/);
  assert.doesNotMatch(renderRtlLatexExpression('\\text{س ص}'),/unsupported/);
});

test('canonical TeX escaped percent matches the literal percentage symbol in RTL', () => {
 const source='٣٥\\%';
 const html=renderRtlLatexExpression(source);
 assert.doesNotMatch(html,/unsupported/);
 assert.match(html,/٣٥/);
 assert.match(html,/>%<\/span>/);
 assert.equal(html,renderRtlLatexExpression('٣٥%'));
});

test('Arabic display digits unify Western and Persian number families without turning Latin identifiers into Arabic',async()=>{
 const {formatDigitsForRtl,localizeStandaloneNumerals}=await import('./arabicRtlMath.ts');
 assert.equal(formatDigitsForRtl('23.75 + ۱۲','arabic-indic'),'٢٣٫٧٥ + ١٢');
 assert.equal(localizeStandaloneNumerals('عدد 3.8 و32 ورمز H2O وFND26','arabic-indic'),'عدد ٣٫٨ و٣٢ ورمز H2O وFND26');
 assert.match(renderRtlLatexExpression('35\\%',{digits:'arabic-indic'}),/٣٥.*٪/);
 assert.match(renderRtlLatexExpression('\\text{H2O}',{digits:'arabic-indic'}),/H2O/);
});

test('mixed prose chooses the surrounding script without changing identifiers',async()=>{const {localizeContextNumerals}=await import('./arabicRtlMath.ts');assert.equal(localizeContextNumerals('عدد 12 then ٣٤ ماء 56 H2O','arabic-indic'),'عدد ١٢ then 34 ماء ٥٦ H2O');});

test('native Arabic vector, physical accents and named symbols preserve operand and explicit direction',()=>{
  for(const [source,mark] of [['\\vec{س}','overrightarrow'],['\\bar{س}','overline'],['\\dot{س}','dot'],['\\ddot{س}','ddot'],['\\hat{س}','hat'],['\\tilde{س}','tilde'],['\\underline{س}','underline']]){
    const html=renderRtlLatexExpression(source);
    assert.match(html,new RegExp('decoration--'+mark));
    assert.match(html,/>س</);assert.doesNotMatch(html,/unsupported/);
  }
  const html=renderRtlLatexExpression('\\operatorname{جا}(س)+\\rho\\phi+\\hbar+\\partial');
  assert.match(html,/>جا</);assert.match(html,/ρ/);assert.match(html,/ϕ/);assert.match(html,/ℏ/);assert.match(html,/∂/);
});

test('bounded native RTL matrices preserve row and logical column order and reject malformed cells',()=>{
  for(const env of ['matrix','pmatrix','bmatrix','vmatrix','Vmatrix']){
    const html=renderRtlLatexExpression('\\begin{'+env+'}١&٢\\\\٣&\\frac{٤}{٥}\\end{'+env+'}');
    assert.match(html,/almeaa-rtl-matrix-table/);
    assert.equal((html.match(/role="row"/g)||[]).length,2);
    assert.equal((html.match(/role="cell"/g)||[]).length,4);
    assert.ok(html.indexOf('>١<')<html.indexOf('>٢<')&&html.indexOf('>٢<')<html.indexOf('>٣<'));
    assert.match(html,/almeaa-rtl-frac/);
  }
  for(const value of ['\\begin{matrix}1&2\\end{pmatrix}','\\begin{matrix}1&2\\\\3\\end{matrix}','\\begin{matrix}1&&2\\end{matrix}','\\begin{matrix}1&2','1&2','\\begin{matrix}\\begin{matrix}1\\end{matrix}\\end{matrix}']){
    assert.match(renderRtlLatexExpression(value),/unsupported/,value);
  }
});

test('digit preferences never disguise ambiguous slash notation left as literal prose',async()=>{
 const {localizeStandaloneNumerals,localizeContextNumerals}=await import('./arabicRtlMath.ts');
 const input='واترك ٥2/3 و٥/3 و√١/٢ كما هي.';
 for(const mode of ['arabic-indic','western'] as const)assert.equal(localizeStandaloneNumerals(input,mode),input);
 assert.equal(localizeContextNumerals(input,'arabic-indic'),input);
});

test('unbraced signed RTL scripts never separate sign and magnitude across baselines',()=>{
  for(const source of ['٥^-٥','س^−١','x_+2','x^\\pm 2','x^\\mp2']) assert.match(renderRtlLatexExpression(source),/almeaa-rtl-math-unsupported/);
  assert.match(renderRtlLatexExpression('٥^{-٥}'),/almeaa-rtl-sup.*?>-<.*?>٥</);
  assert.doesNotMatch(renderRtlLatexExpression('Cl^-'),/unsupported/);
});

test('renderRtlMathText preserves escaped dollars and scientific identifiers like H2O', () => {
  const price = renderRtlMathText('السعر \\$5 و \\$10', { digits: 'arabic-indic' });
  assert.doesNotMatch(price, /almeaa-rtl-math/);
  assert.ok(price.includes('\\$٥') && price.includes('\\$١٠'), price);
  const chem = renderRtlMathText('صيغة الماء H2O هي $س + 1$', { digits: 'arabic-indic' });
  assert.ok(chem.includes('H2O'), chem);
  assert.doesNotMatch(chem, /H٢O/);
});
