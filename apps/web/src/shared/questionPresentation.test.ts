import assert from 'node:assert/strict';
import test from 'node:test';
import { assessmentOptionLabel, optionLabel, resolveContentDirection, resolveDeclaredDirection, resolveOptionLabelIndex, resolveQuestionDirection } from './questionPresentation.ts';

test('resolveOptionLabelIndex uses display order for default labels and original index for custom labels', () => {
  assert.equal(resolveOptionLabelIndex(undefined, 2, 0), 0);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'latin' }, 2, 0), 0);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'latin', optionLabels: ['', '', ''] }, 2, 0), 0);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'latin', optionLabels: ['L0', 'L1', 'L2'] }, 2, 0), 2);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'latin', optionLabels: ['L0', 'L1', 'L2'] }, 0, 1), 0);
  assert.equal(resolveOptionLabelIndex({ optionLabelStyle: 'arabic' }, 2, 0, true), 2);
});

test('custom option labels render by original index for the [2,0,1] shuffled order', () => {
  const presentation = { optionLabelStyle: 'latin' as const, optionLabels: ['أول', 'ثاني', 'ثالث'] };
  const shuffled = [2, 0, 1];
  const labels = shuffled.map((originalIndex, displayIndex) =>
    optionLabel(resolveOptionLabelIndex(presentation, originalIndex, displayIndex), presentation),
  );
  assert.deepEqual(labels, ['ثالث', 'أول', 'ثاني']);
  const defaultLabels = shuffled.map((originalIndex, displayIndex) =>
    optionLabel(resolveOptionLabelIndex({ optionLabelStyle: 'latin' as const }, originalIndex, displayIndex), { optionLabelStyle: 'latin' as const }),
  );
  assert.deepEqual(defaultLabels, ['A', 'B', 'C']);
});

test('path convention overrides a stored wrong label style', () => {
  const options = [{ index: 0, text: 'x' }, { index: 1, text: 'y' }];
  assert.equal(assessmentOptionLabel(undefined, { pathCode: 'tahsili', learnerPresentation: { optionLabelStyle: 'arabic' }, optionsEmbeddedInImage: false, options }, options[1], 1), 'B');
  assert.equal(assessmentOptionLabel(undefined, { pathCode: 'qudurat', learnerPresentation: { optionLabelStyle: 'latin' }, optionsEmbeddedInImage: false, options }, options[1], 1), 'ب');
});


test('authored English text keeps its own left-to-right direction', () => {
  assert.equal(resolveContentDirection('Find the m∠y.'), 'ltr');
  assert.equal(resolveContentDirection('70 degrees'), 'ltr');
  assert.equal(resolveContentDirection('<p>In the figure below, AB is a straight line.</p>'), 'ltr');
});

test('Arabic question text keeps the Arabic page direction', () => {
  assert.equal(resolveContentDirection('إذا كان ٥/٣ من عدد يساوي ١٥ فما العدد؟'), 'rtl');
  assert.equal(resolveContentDirection('حل المعادلة: $2x+3=7$'), 'rtl');
  assert.equal(resolveContentDirection('Choose الإجابة الصحيحة'), 'rtl');
});

test('content without letters inherits the page direction and LaTeX never decides it', () => {
  assert.equal(resolveContentDirection('70'), undefined);
  assert.equal(resolveContentDirection('$\\frac{2}{5}$'), undefined);
  assert.equal(resolveContentDirection('$$\\sqrt{x+1}$$'), undefined);
  assert.equal(resolveContentDirection(''), undefined);
  assert.equal(resolveContentDirection(null), undefined);
});

test('declared direction comes from the label style, then a stored math direction', () => {
  assert.equal(resolveDeclaredDirection({ optionLabelStyle: 'latin' }), 'ltr');
  assert.equal(resolveDeclaredDirection({ optionLabelStyle: 'arabic' }), 'rtl');
  assert.equal(resolveDeclaredDirection({ mathDirection: 'rtl' }), 'rtl');
  assert.equal(resolveDeclaredDirection({ mathDirection: 'ltr' }), 'ltr');
  assert.equal(resolveDeclaredDirection({ optionLabelStyle: 'latin', mathDirection: 'rtl' }), 'ltr');
  assert.equal(resolveDeclaredDirection({}), undefined);
  assert.equal(resolveDeclaredDirection(undefined), undefined);
});

test('a value with no letters takes the question language, and letters still win', () => {
  const english = { optionLabelStyle: 'latin' as const, mathDirection: 'ltr' as const };
  const arabic = { optionLabelStyle: 'arabic' as const, mathDirection: 'rtl' as const };
  assert.equal(resolveQuestionDirection('$\\frac{2}{5}$', english), 'ltr');
  assert.equal(resolveQuestionDirection('70', english), 'ltr');
  assert.equal(resolveQuestionDirection('$\\frac{2}{5}$', arabic), 'rtl');
  assert.equal(resolveQuestionDirection('أوجد الناتج', english), 'rtl');
  assert.equal(resolveQuestionDirection('Find x.', arabic), 'ltr');
  assert.equal(resolveQuestionDirection('70', undefined), undefined);
  assert.equal(resolveQuestionDirection('', undefined), undefined);
});

test('choice order follows declared labels independently of prose and mathematical notation', async () => {
  const { pathPresentation, resolveChoiceDirection } = await import('./questionPresentation.ts');
  const tahsili = pathPresentation({ optionLabelStyle: 'arabic', mathDirection: 'rtl' }, 'TAH-MATH');
  const qudurat = pathPresentation({ optionLabelStyle: 'latin', mathDirection: 'ltr' }, 'QUDRAT');
  assert.equal(resolveChoiceDirection('أوجد القيمة', tahsili), 'ltr');
  assert.equal(resolveQuestionDirection('أوجد القيمة', tahsili), 'rtl');
  assert.equal(resolveChoiceDirection('Find x.', qudurat), 'rtl');
  assert.equal(resolveQuestionDirection('Find x.', qudurat), 'ltr');
  assert.equal(resolveChoiceDirection('Find x.', { mathDirection: 'rtl' }), 'ltr');
  assert.equal(resolveChoiceDirection('70', { mathDirection: 'rtl' }), 'rtl');
  assert.equal(resolveChoiceDirection('70', undefined), 'rtl');
});

test('Arabic quantitative path declares display digits without changing input metadata', async()=>{
 const {pathPresentation}=await import('./questionPresentation.ts');
 const stored={mathDirection:'ltr' as const,optionLabelStyle:'latin' as const};
 assert.equal(pathPresentation(stored,'QDR-QNT')?.numericStyle,'context');
 assert.equal(pathPresentation({mathDirection:'rtl'},'NAFES-MATH')?.numericStyle,'context');
 assert.equal(pathPresentation(stored,'TAH-MATH')?.numericStyle,'context');
 assert.equal(stored.mathDirection,'ltr');
 assert.equal(pathPresentation(stored,'GAT')?.numericStyle,undefined);
});

test('Word-style numeric context is separate for prose and formulas, with explicit overrides',async()=>{
 const {resolveNumericStyles,pathPresentation}=await import('./questionPresentation.ts');
 assert.deepEqual(resolveNumericStyles({numericStyle:'context'},'rtl','ltr'),{text:'arabic-indic',math:'western'});
 assert.deepEqual(resolveNumericStyles({numericStyle:'context'},'ltr','rtl'),{text:'western',math:'arabic-indic'});
 assert.deepEqual(resolveNumericStyles({numericStyle:'western'},'rtl','rtl'),{text:'western',math:'western'});
 assert.deepEqual(resolveNumericStyles({numericStyle:'arabic-indic'},'ltr','ltr'),{text:'arabic-indic',math:'arabic-indic'});
 assert.deepEqual(resolveNumericStyles({numericStyle:'preserve'},'rtl','ltr'),{text:'preserve',math:'preserve'});
 assert.equal(pathPresentation({numericStyle:'preserve'},'QDR-QNT')?.numericStyle,'preserve');
});

test('recognized path aliases agree with authoring defaults while unknown metadata is preserved', async () => {
  const { recognizePathFamily, pathPresentation } = await import('./questionPresentation.ts');
  const stored = { optionLabelStyle: 'latin' as const, mathDirection: 'ltr' as const, numericStyle: 'preserve' as const };
  assert.equal(recognizePathFamily('QUDURAT', 'التحصيلي'), 'qudurat');
  assert.equal(recognizePathFamily('TAH', 'قدرات'), 'tahsili');
  assert.equal(recognizePathFamily('NAFIS', 'التحصيلي'), 'nafes');
  assert.equal(recognizePathFamily('CUSTOM', 'نافس'), 'nafes');
  assert.equal(recognizePathFamily('GAT'), undefined);
  assert.equal(pathPresentation(stored, 'GAT'), stored);
  assert.equal(pathPresentation(stored, 'NAFIS'), stored);
  assert.deepEqual(pathPresentation(stored, 'QDR'), { ...stored, optionLabelStyle: 'arabic', mathDirection: 'rtl' });
});

test('LTR coordinate pair stays before the trailing Arabic note',()=>{
  assert.equal(resolveQuestionDirection('Evaluate $(3, 5)$ — مختلط 25%.',{mathDirection:'ltr'}),'ltr');
  assert.equal(resolveQuestionDirection('احسب $(3, 5)$ — note',{mathDirection:'ltr'}),'rtl');
  assert.equal(resolveQuestionDirection('$x$ ثم الحل',{mathDirection:'ltr'}),'rtl');
});
