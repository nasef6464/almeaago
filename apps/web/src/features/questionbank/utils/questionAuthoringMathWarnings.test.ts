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
