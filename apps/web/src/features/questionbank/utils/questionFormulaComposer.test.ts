import assert from 'node:assert/strict';
import test from 'node:test';
import {editQuestionTable, formatQuestionSelection, captureFormulaRange, applyFormulaRange, createTemplateLatex, validateFormulaLatex, detectFormulaTemplate} from './questionFormulaComposer.ts';
test('table editing keeps math intact and cannot silently remove populated cells',()=>{
  const table=editQuestionTable('سؤال',4,'insert')!;
  const value=table.value.slice(0,table.start)+'$x^2$'+table.value.slice(table.start);
  assert.equal(editQuestionTable(value,table.start,'removeRow'),null);
  const row=editQuestionTable(value,table.start,'row')!;
  assert.equal(editQuestionTable(row.value,row.start,'removeRow')?.value,value);
  const col=editQuestionTable(value,table.start,'column')!;
  assert.equal(editQuestionTable(col.value,col.start,'removeColumn')?.value,value);
  assert.ok(editQuestionTable(value,table.start,'ltr')?.value.includes('<td dir="ltr">$x^2$'));
  assert.equal(editQuestionTable('$x^2$',2,'insert'),null);
});

test('format and reverse mixed text without modifying the formula or surrounding figure',()=>{
  const body='احسب ٢٣ + $x^{12}$', source='<p>'+body+'</p><img src="figure">';
  const bold=formatQuestionSelection(source,3,3+body.length,'bold');
  assert.ok(bold);
  assert.equal(bold.value,'<p><strong>'+body+'</strong></p><img src="figure">');
  assert.equal(formatQuestionSelection(bold.value,bold.start,bold.end,'bold')?.value,source);
  assert.equal(formatQuestionSelection(source,3,source.indexOf('12'),'italic'),null);
  assert.equal(formatQuestionSelection(source,0,5,'underline'),null);
  assert.equal(formatQuestionSelection(source,3,3,'bold'),null);
});
test('switch selected text direction without stacking opposite directions',()=>{
  const ltr=formatQuestionSelection('س ABC',2,5,'ltr');
  assert.ok(ltr);
  const rtl=formatQuestionSelection(ltr.value,ltr.start,ltr.end,'rtl');
  assert.equal(rtl?.value,'س <span dir="rtl">ABC</span>');
});

test('inserts exactly at a plain caret without changing neighboring content',()=>{
  const source='قبل بعد';
  const target=captureFormulaRange(source,4,4);
  assert.ok(target);
  assert.equal(applyFormulaRange(target,source,'\\frac{٢}{٣}'),'قبل $\\frac{٢}{٣}$بعد');
});

test('editing a selected or interior delimited formula retains its delimiter and surroundings',()=>{
  const source='قبل \\[x^{2}\\] بعد';
  const target=captureFormulaRange(source,source.indexOf('x')+1,source.indexOf('x')+1);
  assert.ok(target);
  assert.equal(target.initialLatex,'x^{2}');
  assert.equal(applyFormulaRange(target,source,'\\sqrt{x}'),'قبل \\[\\sqrt{x}\\] بعد');
});

test('stale source and markup attribute targets fail closed',()=>{
  const target=captureFormulaRange('<p>قبل $x$ بعد</p>',8,8);
  assert.ok(target);
  assert.equal(applyFormulaRange(target,'<p>Changed</p>','x'),null);
  const rich='<p title="hidden $x$">text</p>';
  assert.equal(captureFormulaRange(rich,rich.indexOf('x'),rich.indexOf('x')),null);
  assert.equal(captureFormulaRange('<p>one</p><p>two</p>',4,14),null);
  assert.equal(captureFormulaRange('plain',-1,99),null);
});

test('visual templates serialize exactly, independently of display direction',()=>{
  assert.equal(createTemplateLatex('fraction',['٢','٣']),'\\frac{٢}{٣}');
  assert.equal(createTemplateLatex('indexedRoot',['س+١','٣']),'\\sqrt[٣]{س+١}');
  assert.equal(createTemplateLatex('power',['x','2']),'x^{2}');
  assert.equal(createTemplateLatex('subscript',['H','2']),'H_{2}');
  assert.equal(createTemplateLatex('fraction',['2','']),null);
});

test('validates actual RTL subset without altering authored source',()=>{
  assert.equal(validateFormulaLatex('\\frac{س}{ص}','rtl'),null);
  assert.equal(validateFormulaLatex('\\sqrt[٣]{س+١}','rtl'),null);
  assert.equal(validateFormulaLatex('a<b','ltr'),null);
  assert.equal(validateFormulaLatex('\\overleftarrow{\\text{س ص}}','rtl'),null);
  assert.equal(validateFormulaLatex('\\pi نق^٢','rtl'),null);
  assert.notEqual(validateFormulaLatex('\\int_{0}^{1} x','rtl'),null);
  assert.notEqual(validateFormulaLatex('\\frac{x','rtl'),null);
  assert.notEqual(validateFormulaLatex('x$ y','ltr'),null);
  assert.notEqual(validateFormulaLatex('\\href{https://example.com}{x}','ltr'),null);
});

test('existing simple authored formulas reopen as visual slots without guessing',()=>{
  assert.deepEqual(detectFormulaTemplate('\\frac{٢}{٣}'),{kind:'fraction',slots:['٢','٣']});
  assert.deepEqual(detectFormulaTemplate('\\sqrt[3]{x}'),{kind:'indexedRoot',slots:['x','3']});
  assert.deepEqual(detectFormulaTemplate('x^{2}'),{kind:'power',slots:['x','2']});
  assert.equal(detectFormulaTemplate('H_{2}SO_{4}'),null);
  assert.equal(detectFormulaTemplate('\\frac{\\sqrt{x}}{2}'),null);
});

test('formula selection never crosses a real markup or comment boundary',()=>{
  for(const source of ['<b>$x</b>$ rest','$x<b>y$</b>','<b>$x</b><i>y$</i>','$x<!-- preserved -->y$']){
    const start=source.indexOf('$')+1;
    assert.equal(captureFormulaRange(source,start,start),null,source);
  }
  const valid='<b>$x$</b> rest';
  const target=captureFormulaRange(valid,4,4);
  assert.ok(target);
  assert.equal(applyFormulaRange(target,valid,'y'),'<b>$y$</b> rest');
  for(const expr of ['a<b','a&lt;b','a&lt;b&gt;c']){
    const source='<b>$'+expr+'$</b>';
    const selection=captureFormulaRange(source,4,4);
    assert.ok(selection,source);
    assert.equal(selection.initialLatex,expr);
    assert.equal(validateFormulaLatex(selection.initialLatex,'ltr'),null);
    assert.equal(applyFormulaRange(selection,source,expr),source);
  }
});

test('visual matrix templates generate and reopen exact logical source in both directions',()=>{
  const slots=['١','٢','٣','٤'];
  const latex=createTemplateLatex('matrix2',slots);
  assert.equal(latex,'\\begin{pmatrix}١&٢\\\\٣&٤\\end{pmatrix}');
  assert.equal(validateFormulaLatex(latex!,'rtl'),null);
  assert.deepEqual(detectFormulaTemplate(latex!),{kind:'matrix2',slots});
  assert.equal(createTemplateLatex('matrix2',['1&2','3','4','5']),null);
  assert.equal(createTemplateLatex('matrix3',slots),null);
});


test('formula composer explains ambiguous numeric LTR scope without rejecting grouped or shorthand TeX', () => {
  assert.match(validateFormulaLatex('x^12','ltr') ?? '',/ضع الأقواس المعقوفة لتحديد المقصود/);
  assert.match(validateFormulaLatex('\\sqrt[3]12','ltr') ?? '',/ضع الأقواس/);
  assert.equal(validateFormulaLatex('x^{12}','ltr'),null);
  assert.equal(validateFormulaLatex('x^{1}2','ltr'),null);
  assert.equal(validateFormulaLatex('\\frac12','ltr'),null);
});
