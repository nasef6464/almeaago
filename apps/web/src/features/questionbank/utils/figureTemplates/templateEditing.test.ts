import assert from 'node:assert/strict';
import test from 'node:test';
import { toAsciiDigits } from '../svgToWebp.ts';
import { editFigureTemplateField, parseFigureNumber } from './templateEditing.ts';
import type { CoordinateAxesTemplateSpec, NumberLineTemplateSpec } from './types.ts';

test('numeric figure input accepts Arabic, Persian and ASCII digits without altering textual labels', () => {
  assert.equal(parseFigureNumber('−٢٫٥',toAsciiDigits),-2.5);
  assert.equal(parseFigureNumber('۳',toAsciiDigits),3);
  assert.equal(parseFigureNumber('12.75',toAsciiDigits),12.75);
  assert.equal(parseFigureNumber('',toAsciiDigits),null);
  assert.equal(parseFigureNumber('1e999',toAsciiDigits),null);
  const edited=editFigureTemplateField({kind:'circle',radiusLabel:'6 سم',facts:[6]},'radius','٦ سم',toAsciiDigits);
  assert.ok(edited.ok && edited.spec.kind==='circle');
  assert.equal(edited.spec.radiusLabel,'٦ سم');
  assert.deepEqual(edited.spec.facts,[6]);
});

test('number-line range must remain finite, ordered and include existing landmarks', () => {
  const spec:NumberLineTemplateSpec={kind:'number_line',min:-2,max:6,points:[{value:3}],ray:{from:3,direction:'right'},facts:[-2,6,3]};
  for(const value of ['7','4','', '∞']) assert.equal(editFigureTemplateField(spec,'min',value,toAsciiDigits).ok,false);
  const good=editFigureTemplateField(spec,'min','-۲',toAsciiDigits);
  assert.ok(good.ok && good.spec.kind==='number_line');
  assert.equal(good.spec.min,-2);
  assert.equal(spec.min,-2);
});

test('coordinate edit updates only endpoints attached to the edited point', () => {
  const spec:CoordinateAxesTemplateSpec={kind:'coordinate_axes',xRange:[-4,4],yRange:[-4,4],points:[{x:0,y:0},{x:3,y:4}],segments:[{from:[0,0],to:[3,4]},{from:[3,4],to:[-1,-1]},{from:[0,0],to:[1,2]}],facts:[3,4]};
  const result=editFigureTemplateField(spec,'x','١',toAsciiDigits);
  assert.ok(result.ok && result.spec.kind==='coordinate_axes');
  assert.deepEqual(result.spec.points?.[1],{x:1,y:4});
  assert.deepEqual(result.spec.segments,[{from:[0,0],to:[1,4]},{from:[1,4],to:[-1,-1]},{from:[0,0],to:[1,2]}]);
  assert.deepEqual(spec.segments?.[0].to,[3,4]);
  assert.equal(editFigureTemplateField(spec,'x','5',toAsciiDigits).ok,false);
  const onAxis = editFigureTemplateField(spec, 'y', '0', toAsciiDigits);
  assert.ok(onAxis.ok);
  assert.equal(editFigureTemplateField(onAxis.spec, 'x', '0', toAsciiDigits).ok, false);
});
