import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectAuthoringMath, authoringMathWarningLabel } from './questionAuthoringMathWarnings.ts';

test('math warning is localized to canonical question field, preserves Unicode and valid formulas', () => {
  const input = [
    {text:'$\\frac{1}{2}$', options:[{text:'Na⁺'},{text:'$\\sqrt{$'}], explanation:'H₂O'},
    {text:'٥/٣', sourceMeta:{passage:'قيمة \\(x^2'}, options:[{text:'$x^2$'}]},
  ];
  assert.deepEqual(inspectAuthoringMath(input), [
    {label:'سؤال 1 — الخيار 2',warning:'invalid_tex'},
    {label:'سؤال 2 — القطعة',warning:'unclosed_delimiter'},
  ]);
  assert.equal(input[0].options[1].text,'$\\sqrt{$');
  assert.match(authoringMathWarningLabel(inspectAuthoringMath(input)[0]),/الخيار 2/);
});

test('large valid batches are fully checked and a late syntax error identifies its question', async () => {
  const {inspectImportAuthoringMath}=await import('./questionAuthoringMathWarnings.ts');
  const versions=Array.from({length:100},()=>({text:'$x$ $y$ $z$',options:[{text:'$a$'},{text:'$b$'}]}));
  assert.deepEqual(await inspectImportAuthoringMath(versions),[]);
  versions[99].text='$\\frac{1}{$';
  assert.deepEqual(await inspectImportAuthoringMath(versions),[{label:'سؤال 100 — نص السؤال',warning:'invalid_tex'}]);
});

test('oversized math is identified by question without pretending it is invalid, and a changed draft cancels checking', async () => {
  const {inspectImportAuthoringMath}=await import('./questionAuthoringMathWarnings.ts');
  const warnings=await inspectImportAuthoringMath([{text:'$'+'x'.repeat(2500)+'$'},{text:'$x$'}]);
  assert.deepEqual(warnings,[{label:'سؤال 1 — نص السؤال',warning:'limit'}]);
  assert.match(authoringMathWarningLabel(warnings![0]),/ليست نتيجة خطأ/);
  let checks=0;
  assert.equal(await inspectImportAuthoringMath([{text:'$x$'},{text:'$y$'}],()=>++checks<2),null);
});

test('direction-aware import identifies unsupported Arabic math without blocking valid English math or flipping source',async()=>{
 const {inspectImportAuthoringMath}=await import('./questionAuthoringMathWarnings.ts');
 const original='$\\int_0^1 x^2\\,dx$';
 const versions=[{text:original,sourceMeta:{learnerPresentation:{mathDirection:'rtl'}}},{text:original,sourceMeta:{learnerPresentation:{mathDirection:'ltr'}}}];
 const warnings=await inspectImportAuthoringMath(versions);
 assert.deepEqual(warnings,[{label:'سؤال 1 — نص السؤال',warning:'unsupported_rtl'}]);
 assert.match(authoringMathWarningLabel(warnings![0]),/العرض العربي/);
 assert.equal(versions[0].text,original);
});

test('approval checks exact effective path, all revision fields and never silently accepts warnings',async()=>{
 const {assertQuestionMathApprovalReady}=await import('./questionAuthoringMathWarnings.ts');
 const base={id:'sample',currentVersion:2,pathCode:'QUDRAT',learnerPresentation:{mathDirection:'ltr' as const},version:{version:2,text:'$\\sin(س)$'},options:[{text:'$1$'},{text:'$2$'}]};
 assert.throws(()=>assertQuestionMathApprovalReady(base,'sample',2),/العرض العربي/);
 assert.doesNotThrow(()=>assertQuestionMathApprovalReady({...base,pathCode:'TAH-MATH',learnerPresentation:{mathDirection:'rtl'}},'sample',2));
 assert.throws(()=>assertQuestionMathApprovalReady(base,'sample',3),/الإصدار/);
 assert.throws(()=>assertQuestionMathApprovalReady({...base,pathCode:undefined},'sample',2),/المسار/);
 assert.throws(()=>assertQuestionMathApprovalReady({...base,pathCode:'TAH-MATH',version:{version:2,text:'$5$'},options:[{text:'$\\frac{1}{$'}]},'sample',2),/الخيار 1/);
 assert.throws(()=>assertQuestionMathApprovalReady({...base,pathCode:'TAH-MATH',version:{version:2,text:'$'+'x'.repeat(2500)+'$'}},'sample',2),/لم يكتمل/);
});


test('ambiguous LTR authoring is localized to the exact field and blocks approval without rewriting source', async () => {
  const {assertQuestionMathApprovalReady}=await import('./questionAuthoringMathWarnings.ts');
  const original='$\\almeaaLTR{\\sqrt[3]12}$';
  const base={id:'sample',currentVersion:2,pathCode:'QDR',version:{version:2,text:'سؤال',explanation:original},options:[{text:'$1$'},{text:'$2$'}]};
  const warnings=inspectAuthoringMath([{...base.version,options:base.options}],{mathDirection:'rtl'});
  assert.deepEqual(warnings,[{label:'الشرح',warning:'ambiguous_tex_argument'}]);
  assert.match(authoringMathWarningLabel(warnings[0]),/ضع الأقواس المعقوفة لتحديد المقصود/);
  assert.throws(()=>assertQuestionMathApprovalReady(base,'sample',2),/ضع الأقواس/);
  assert.equal(base.version.explanation,original);
  assert.doesNotThrow(()=>assertQuestionMathApprovalReady({...base,version:{...base.version,explanation:'$\\almeaaLTR{\\sqrt[3]{12}}$'}},'sample',2));
});

test('math warning confirm is injected async: cancel blocks, no warnings never asks', async () => {
  const {confirmAuthoringMathWarnings}=await import('./questionAuthoringMathWarnings.ts');
  const warnings=[{label:'نص السؤال',warning:'invalid_tex' as const}];
  let asked='';
  assert.equal(await confirmAuthoringMathWarnings(warnings,async(message)=>{asked=message;return false;}),false);
  assert.match(asked,/تنبيه قبل الحفظ/);
  assert.equal(await confirmAuthoringMathWarnings(warnings,async()=>true),true);
  assert.equal(await confirmAuthoringMathWarnings([],async()=>{throw Error('must not ask');}),true);
});
