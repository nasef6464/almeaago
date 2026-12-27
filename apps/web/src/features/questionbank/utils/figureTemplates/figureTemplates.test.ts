import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeSvgSource, validateFigureNumbers } from '../svgToWebp.ts';
import { createBuildValidatedFigureSvg } from './renderTemplates.ts';
import type { FigureTemplateSpec } from './types.ts';

const buildValidatedFigureSvg = createBuildValidatedFigureSvg({
  sanitizeSvgSource,
  validateFigureNumbers,
});

const VALID_TEMPLATES: ReadonlyArray<{ spec: FigureTemplateSpec; questionText?: string; expectRegex: RegExp }> = [
  {
    spec: {
      kind: 'triangle',
      rightAngle: true,
      vertices: ['أ', 'ب', 'ج'],
      sides: { a: '4 سم', b: '3 سم', c: '5 سم' },
      angles: { A: '53°' },
      facts: [3, 4, 5, 53],
    },
    questionText: 'أوجد طول الوتر في المثلث القائم',
    expectRegex: /<polyline[^>]*points=/,
  },
  {
    spec: {
      kind: 'circle',
      centerLabel: 'م',
      radiusLabel: '6 سم',
      centralAngleLabel: '60°',
      facts: [6, 60],
    },
    questionText: 'احسب مساحة القطاع الدائري',
    expectRegex: /<circle[\s\S]*60°[\s\S]*6 سم/,
  },
  {
    spec: {
      kind: 'circle',
      diameterLabel: '10 سم',
      chordLabel: '8 سم',
      facts: [10, 8],
    },
    expectRegex: /<circle[\s\S]*10 سم[\s\S]*8 سم/,
  },
  {
    spec: {
      kind: 'rectangle',
      square: false,
      widthLabel: '12 سم',
      heightLabel: '5 سم',
      diagonalLabel: '13 سم',
      rightAngles: true,
      facts: [12, 5, 13],
    },
    expectRegex: /<rect[\s\S]*13 سم[\s\S]*12 سم/,
  },
  {
    spec: {
      kind: 'parallel_lines',
      angles: { upperRight: '70°', lowerLeft: '110°' },
      facts: [70, 110],
    },
    expectRegex: /marker-end="url\(#arrow\)"[\s\S]*70°[\s\S]*110°/,
  },
  {
    spec: {
      kind: 'number_line',
      min: -2,
      max: 6,
      step: 2,
      points: [{ value: 3, label: 'س' }],
      ray: { from: 3, direction: 'right', inclusive: true },
      facts: [-2, 6, 3],
    },
    expectRegex: /-2[\s\S]*6[\s\S]*<circle[\s\S]*3/,
  },
  {
    spec: {
      kind: 'coordinate_axes',
      xRange: [-4, 4],
      yRange: [-4, 4],
      points: [
        { x: 0, y: 0, label: 'و' },
        { x: 3, y: 4, label: 'أ', showCoords: true },
      ],
      segments: [{ from: [0, 0], to: [3, 4], dashed: false }],
      facts: [3, 4],
    },
    expectRegex: /<tspan direction="rtl" unicode-bidi="isolate">أ<\/tspan> <tspan direction="ltr" unicode-bidi="isolate">\(3, 4\)<\/tspan>/,
  },
  {
    spec: {
      kind: 'simple_circuit',
      topology: 'parallel',
      voltageLabel: '12 V',
      resistors: [
        { label: 'م₁', valueLabel: '4 Ω' },
        { label: 'م₂', valueLabel: '6 Ω' },
      ],
      ammeterLabel: 'A',
      voltmeterLabel: 'V',
      facts: [12, 4, 6],
    },
    expectRegex: /4 Ω[\s\S]*6 Ω[\s\S]*12 V/,
  },
  {
    spec: {
      kind: 'simple_circuit',
      topology: 'series',
      voltageLabel: '24 V',
      resistors: [
        { label: 'م₁', valueLabel: '5 Ω' },
        { label: 'م₂', valueLabel: '7 Ω' },
      ],
      ammeterLabel: 'A',
      voltmeterLabel: 'V',
      facts: [24, 5, 7],
    },
    expectRegex: /5 Ω[\s\S]*7 Ω[\s\S]*24 V/,
  },
];

test('all 7 deterministic geometry and circuit templates pass sanitizeSvgSource and validateFigureNumbers', () => {
  for (const item of VALID_TEMPLATES) {
    const built = buildValidatedFigureSvg(item.spec, item.questionText);
    assert.equal(built.ok, true, `Template ${item.spec.kind} failed: ${built.ok ? '' : built.reasons.join('; ')}`);
    if (!built.ok) continue;
    assert.match(built.svg, item.expectRegex);
    const resanitized = sanitizeSvgSource(built.svg);
    assert.equal(resanitized.ok, true);
    const rechecked = validateFigureNumbers(built.svg, { figureFacts: item.spec.facts, questionText: item.questionText });
    assert.equal(rechecked.valid, true);
  }
});

test('buildValidatedFigureSvg accepts numbers coming solely from questionText and rejects foreign numbers', () => {
  const fromQuestion = buildValidatedFigureSvg(
    { kind: 'triangle', sides: { a: '8', b: '6', c: '10' }, facts: [8, 6] },
    'مثلث أطوال أضلاعه 8 و 6 والوتر يساوي 10',
  );
  assert.equal(fromQuestion.ok, true);

  const foreignNumber = buildValidatedFigureSvg(
    { kind: 'triangle', sides: { a: '8', b: '6', c: '99' }, facts: [8, 6] },
    'مثلث أطوال أضلاعه 8 و 6',
  );
  assert.equal(foreignNumber.ok, false);
  if (!foreignNumber.ok) {
    assert.deepEqual(foreignNumber.unexpectedNumbers, ['99']);
  }
});

test('buildValidatedFigureSvg rejects XSS payloads injected via template labels or titles', () => {
  const payloads = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<foreignObject><div>xss</div></foreignObject>',
    'javascript:alert(1)',
    'طول onclick=steal()',
  ];
  for (const xss of payloads) {
    const res = buildValidatedFigureSvg({
      kind: 'rectangle',
      widthLabel: xss,
      heightLabel: '5',
      facts: [5],
    });
    assert.equal(res.ok, false, `Expected XSS label to be rejected: ${xss}`);
    if (!res.ok) {
      assert.equal(res.svg, '');
      assert.ok(res.reasons.length > 0);
    }
  }
});

test('generated figures have transparent canvases, contrasting ink and unchanged semantic masks', () => {
  for (const { spec, questionText } of VALID_TEMPLATES) {
    const built = buildValidatedFigureSvg(spec, questionText);
    assert.equal(built.ok, true);
    if (!built.ok) continue;
    assert.doesNotMatch(built.svg, /<rect x="0" y="0"/, 'no opaque background or border');
    assert.match(built.svg, /<text[^>]+stroke="#ffffff"[^>]+paint-order="stroke fill"/);
    assert.match(built.svg, /stroke="#ffffff"[^>]+stroke-width=/, 'contrasting outline');
  }
  const open = buildValidatedFigureSvg({kind:'number_line',min:0,max:4,ray:{from:2,direction:'right',inclusive:false},facts:[0,2,4]});
  assert.ok(open.ok && /<circle[^>]+fill="#ffffff"/.test(open.svg));
});


test('coordinate tuple keeps signed and decimal values in their literal x/y order', () => {
  const built = buildValidatedFigureSvg({kind:'coordinate_axes',xRange:[-5,5],yRange:[-5,5],points:[{x:-3,y:1.5,label:'أ٢',showCoords:true}],facts:[3,1.5,2]});
  assert.ok(built.ok);
  if (built.ok) {
    assert.match(built.svg, /<tspan direction="rtl" unicode-bidi="isolate">أ٢<\/tspan> <tspan direction="ltr" unicode-bidi="isolate">\(-3, 1.5\)<\/tspan>/);
  }
});
