import type {
  CircleTemplateSpec,
  CoordinateAxesTemplateSpec,
  FigureLabelValue,
  FigureTemplateSpec,
  NumberLineTemplateSpec,
  ParallelLinesTemplateSpec,
  RectangleTemplateSpec,
  SimpleCircuitTemplateSpec,
  TriangleTemplateSpec,
  ValidatedFigureResult,
} from './types';

export interface FigureSvgDeps {
  sanitizeSvgSource: (rawSvg: string) => { ok: true; sanitizedSvg: string; width: number | null; height: number | null } | { ok: false; sanitizedSvg: ''; reasons: string[] };
  validateFigureNumbers: (svgSource: string, opts: { figureFacts?: readonly (string | number)[]; questionText?: string }) => {
    valid: boolean; svgNumbers: string[]; allowedNumbers: string[]; unexpectedNumbers: string[];
  };
}

const INK = '#0f172a';
const MUTED = '#475569';
const ACCENT = '#2563eb';
const GRID = '#94a3b8';
const XSS_LABEL_RE = /<[a-z/!?]|javascript:|vbscript:|\bon[a-z]+\s*=|data\s*:\s*(?:text\/html|image\/svg\+xml)/i;

function assertSafeText(value: FigureLabelValue | undefined, context: string): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (XSS_LABEL_RE.test(str)) {
    throw new Error(`Unsafe XSS payload rejected in ${context}`);
  }
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function collectUnsafeLabelErrors(spec: FigureTemplateSpec): string[] {
  const errors: string[] = [];
  const check = (val: unknown, path: string): void => {
    if (typeof val === 'string' && XSS_LABEL_RE.test(val)) {
      errors.push(`Unsafe XSS payload rejected in ${path}`);
    } else if (Array.isArray(val)) {
      val.forEach((item, idx) => check(item, `${path}[${idx}]`));
    } else if (val && typeof val === 'object') {
      for (const [key, nested] of Object.entries(val)) check(nested, `${path}.${key}`);
    }
  };
  check(spec, spec.kind);
  return errors;
}

function svgText(x: number, y: number, value: FigureLabelValue | undefined, opts: {
  size?: number; weight?: 'normal' | 'bold'; fill?: string; anchor?: 'middle' | 'start' | 'end'; context?: string;
} = {}): string {
  if (value === undefined || value === '') return '';
  const escaped = assertSafeText(value, opts.context ?? 'label');
  const size = opts.size ?? 15;
  const weight = opts.weight ?? 'normal';
  const fill = opts.fill ?? INK;
  const anchor = opts.anchor ?? 'middle';
  return `<text x="${x}" y="${y}" font-family="Tajawal, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke fill" text-anchor="${anchor}" dominant-baseline="middle">${escaped}</text>`;
}

// A coordinate tuple is intrinsically LTR even next to an Arabic point
// label. Isolate each run so bidi cannot swap the x and y values visually.
function svgPointCoordinates(px: number, py: number, label: string, x: number, y: number): string {
  const name = assertSafeText(label, 'axes.point.label');
  const tuple = assertSafeText(`(${x}, ${y})`, 'axes.point.coordinates');
  const labelRun = name ? `<tspan direction="rtl" unicode-bidi="isolate">${name}</tspan> ` : '';
  return `<text x="${px}" y="${py}" font-family="Tajawal, sans-serif" font-size="13" font-weight="bold" fill="${INK}" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke fill" text-anchor="middle" dominant-baseline="middle" direction="ltr" unicode-bidi="isolate">${labelRun}<tspan direction="ltr" unicode-bidi="isolate">${tuple}</tspan></text>`;
}

function arrowMarkerDef(id = 'arrow', color = INK): string {
  return `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${color}" stroke="#ffffff" stroke-width="1.1" stroke-linejoin="round" paint-order="stroke fill"/></marker>`;
}

// The source is produced exclusively by the templates below. Put a thin
// light outline behind dark/blue semantic strokes, not around the canvas.
// Preserve authored fill/geometry and avoid duplicating arrow markers.
function contrastGeometry(body: string): string {
  return body.replace(/<(?:line|polyline|polygon|circle|rect|path)\b[^>]*\/>/g, (shape) => {
    const stroke = /stroke="(#[a-f0-9]{6})"/i.exec(shape);
    const width = /stroke-width="([0-9.]+)"/.exec(shape);
    if (stroke && width && stroke[1] !== GRID) {
      const halo = shape
        .replace(/fill="[^"]*"/g, 'fill="none"')
        .replace(/fill-opacity="[^"]*"/g, '')
        .replace(/stroke="#[a-f0-9]{6}"/i, 'stroke="#ffffff"')
        .replace(/stroke-width="[0-9.]+"/, 'stroke-width="' + (Number(width[1]) + 2.6) + '"')
        .replace(/marker-(?:start|end)="[^"]*"/g, '');
      return halo + shape;
    }
    if (!stroke && /^<circle\b/.test(shape) && /fill="(?:#0f172a|#2563eb)"/.test(shape)) {
      return shape.replace('/>', ' stroke="#ffffff" stroke-width="2.2" paint-order="stroke fill"/>');
    }
    return shape;
  });
}

function wrapSvg(width: number, height: number, defs: string, body: string, title?: string): string {
  const w = Math.max(120, Math.round(width));
  const h = Math.max(100, Math.round(height));
  const titleEl = title ? `<title>${assertSafeText(title, 'title')}</title>` : '';
  const defsEl = defs ? `<defs>${defs}</defs>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${titleEl}${defsEl}${contrastGeometry(body)}</svg>`;
}

function renderTriangle(spec: TriangleTemplateSpec): string {
  const w = spec.dimensions?.width ?? 360;
  const h = spec.dimensions?.height ?? 240;
  const [vA, vB, vC] = spec.vertices ?? ['أ', 'ب', 'ج'];
  const A = spec.rightAngle ? { x: w * 0.78, y: h * 0.2 } : { x: w * 0.5, y: h * 0.18 };
  const B = spec.rightAngle ? { x: w * 0.78, y: h * 0.8 } : { x: w * 0.82, y: h * 0.8 };
  const C = { x: w * 0.18, y: h * 0.8 };
  const rightMark = spec.rightAngle ? `<polyline points="${B.x - 16},${B.y} ${B.x - 16},${B.y - 16} ${B.x},${B.y - 16}" fill="none" stroke="${ACCENT}" stroke-width="1.8"/>` : '';
  const parts = [
    `<polygon points="${A.x},${A.y} ${B.x},${B.y} ${C.x},${C.y}" fill="#93c5fd" fill-opacity="0.45" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`,
    rightMark,
    svgText(A.x, A.y - 14, vA, { weight: 'bold', fill: ACCENT, context: 'triangle.vertexA' }),
    svgText(B.x + 14, B.y + 8, vB, { weight: 'bold', fill: ACCENT, context: 'triangle.vertexB' }),
    svgText(C.x - 14, C.y + 8, vC, { weight: 'bold', fill: ACCENT, context: 'triangle.vertexC' }),
    svgText((B.x + C.x) / 2, B.y + 18, spec.sides?.a, { context: 'triangle.sides.a' }),
    svgText(B.x + 22, (A.y + B.y) / 2, spec.sides?.b, { context: 'triangle.sides.b' }),
    svgText((A.x + C.x) / 2 - 18, (A.y + C.y) / 2 - 6, spec.sides?.c, { context: 'triangle.sides.c' }),
    svgText(A.x + (spec.rightAngle ? -16 : 0), A.y + 26, spec.angles?.A, { size: 13, fill: MUTED, context: 'triangle.angles.A' }),
    svgText(B.x - 24, B.y - 18, spec.angles?.B, { size: 13, fill: MUTED, context: 'triangle.angles.B' }),
    svgText(C.x + 28, C.y - 16, spec.angles?.C, { size: 13, fill: MUTED, context: 'triangle.angles.C' }),
  ];
  return wrapSvg(w, h, '', parts.join(''), spec.title);
}

function renderCircle(spec: CircleTemplateSpec): string {
  const w = spec.dimensions?.width ?? 320;
  const h = spec.dimensions?.height ?? 260;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.34;
  const angleRad = -Math.PI / 3;
  const sx = cx + r * Math.cos(angleRad);
  const sy = cy + r * Math.sin(angleRad);
  const parts = [
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#93c5fd" fill-opacity="0.35" stroke="${INK}" stroke-width="2.2"/>`,
    spec.centralAngleLabel !== undefined ? `<path d="M ${cx} ${cy} L ${cx + r} ${cy} A ${r} ${r} 0 0 0 ${sx.toFixed(1)} ${sy.toFixed(1)} Z" fill="#60a5fa" fill-opacity="0.65" stroke="${ACCENT}" stroke-width="1.8"/>` : '',
    spec.centralAngleLabel !== undefined ? svgText(cx + r * 0.42, cy - r * 0.22, spec.centralAngleLabel, { size: 13, weight: 'bold', fill: ACCENT, context: 'circle.centralAngleLabel' }) : '',
    spec.radiusLabel !== undefined ? `<line x1="${cx}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="${ACCENT}" stroke-width="2"/>` : '',
    spec.radiusLabel !== undefined ? svgText(cx + r * 0.52, cy + 16, spec.radiusLabel, { size: 14, context: 'circle.radiusLabel' }) : '',
    spec.diameterLabel !== undefined ? `<line x1="${cx - r}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="${INK}" stroke-width="1.8" stroke-dasharray="5 3"/>` : '',
    spec.diameterLabel !== undefined ? svgText(cx - r * 0.48, cy + 18, spec.diameterLabel, { size: 14, context: 'circle.diameterLabel' }) : '',
    spec.chordLabel !== undefined ? `<line x1="${cx - r * 0.72}" y1="${cy - r * 0.68}" x2="${cx + r * 0.72}" y2="${cy - r * 0.68}" stroke="${INK}" stroke-width="1.8"/>` : '',
    spec.chordLabel !== undefined ? svgText(cx, cy - r * 0.84, spec.chordLabel, { size: 14, context: 'circle.chordLabel' }) : '',
    `<circle cx="${cx}" cy="${cy}" r="3.5" fill="${INK}"/>`,
    svgText(cx - 10, cy + 14, spec.centerLabel ?? 'م', { weight: 'bold', size: 14, context: 'circle.centerLabel' }),
  ];
  return wrapSvg(w, h, '', parts.join(''), spec.title);
}

function renderRectangle(spec: RectangleTemplateSpec): string {
  const w = spec.dimensions?.width ?? 360;
  const h = spec.dimensions?.height ?? 230;
  const bw = spec.square ? Math.min(w, h) * 0.58 : w * 0.62;
  const bh = spec.square ? bw : h * 0.54;
  const x = (w - bw) / 2;
  const y = (h - bh) / 2;
  const v = spec.vertices ?? ['أ', 'ب', 'ج', 'د'];
  const corners = spec.rightAngles
    ? `<polyline points="${x + 14},${y} ${x + 14},${y + 14} ${x},${y + 14}" fill="none" stroke="${ACCENT}" stroke-width="1.6"/><polyline points="${x + bw - 14},${y + bh} ${x + bw - 14},${y + bh - 14} ${x + bw},${y + bh - 14}" fill="none" stroke="${ACCENT}" stroke-width="1.6"/>`
    : '';
  const diag = spec.diagonalLabel !== undefined
    ? `<line x1="${x + bw}" y1="${y}" x2="${x}" y2="${y + bh}" stroke="${ACCENT}" stroke-width="1.8" stroke-dasharray="6 4"/>${svgText(w / 2, h / 2 - 12, spec.diagonalLabel, { size: 14, fill: ACCENT, weight: 'bold', context: 'rectangle.diagonalLabel' })}`
    : '';
  const parts = [
    `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" fill="#93c5fd" fill-opacity="0.4" stroke="${INK}" stroke-width="2.2"/>`,
    corners,
    diag,
    svgText(w / 2, y + bh + 18, spec.widthLabel, { context: 'rectangle.widthLabel' }),
    svgText(x + bw + 24, h / 2, spec.heightLabel, { context: 'rectangle.heightLabel' }),
    svgText(x + bw + 12, y - 10, v[0], { weight: 'bold', fill: ACCENT, context: 'rectangle.v0' }),
    svgText(x - 12, y - 10, v[1], { weight: 'bold', fill: ACCENT, context: 'rectangle.v1' }),
    svgText(x - 12, y + bh + 12, v[2], { weight: 'bold', fill: ACCENT, context: 'rectangle.v2' }),
    svgText(x + bw + 12, y + bh + 12, v[3], { weight: 'bold', fill: ACCENT, context: 'rectangle.v3' }),
  ];
  return wrapSvg(w, h, '', parts.join(''), spec.title);
}

function renderParallelLines(spec: ParallelLinesTemplateSpec): string {
  const w = spec.dimensions?.width ?? 380;
  const h = spec.dimensions?.height ?? 240;
  const y1 = 76;
  const y2 = 166;
  const parts = [
    `<line x1="42" y1="${y1}" x2="${w - 42}" y2="${y1}" stroke="${INK}" stroke-width="2.2" marker-start="url(#arrow)" marker-end="url(#arrow)"/>`,
    `<line x1="42" y1="${y2}" x2="${w - 42}" y2="${y2}" stroke="${INK}" stroke-width="2.2" marker-start="url(#arrow)" marker-end="url(#arrow)"/>`,
    `<polyline points="104,${y1 - 5} 112,${y1} 104,${y1 + 5}" fill="none" stroke="${ACCENT}" stroke-width="1.8"/>`,
    `<polyline points="104,${y2 - 5} 112,${y2} 104,${y2 + 5}" fill="none" stroke="${ACCENT}" stroke-width="1.8"/>`,
    `<line x1="252" y1="26" x2="128" y2="${h - 24}" stroke="${ACCENT}" stroke-width="2.1" marker-start="url(#arrow)" marker-end="url(#arrow)"/>`,
    svgText(w - 24, y1, spec.topLineLabel ?? 'ل₁', { size: 14, weight: 'bold', context: 'parallel.topLine' }),
    svgText(w - 24, y2, spec.bottomLineLabel ?? 'ل₂', { size: 14, weight: 'bold', context: 'parallel.bottomLine' }),
    svgText(266, 30, spec.transversalLabel ?? 'ق', { size: 14, weight: 'bold', fill: ACCENT, context: 'parallel.transversal' }),
    svgText(246, y1 - 16, spec.angles?.upperRight, { size: 14, weight: 'bold', context: 'parallel.upperRight' }),
    svgText(190, y1 - 16, spec.angles?.upperLeft, { size: 14, weight: 'bold', context: 'parallel.upperLeft' }),
    svgText(196, y2 - 16, spec.angles?.lowerRight, { size: 14, weight: 'bold', context: 'parallel.lowerRight' }),
    svgText(140, y2 + 18, spec.angles?.lowerLeft, { size: 14, weight: 'bold', context: 'parallel.lowerLeft' }),
  ];
  return wrapSvg(w, h, arrowMarkerDef(), parts.join(''), spec.title);
}

function renderNumberLine(spec: NumberLineTemplateSpec): string {
  if (!Number.isFinite(spec.min) || !Number.isFinite(spec.max) || spec.min >= spec.max) {
    throw new Error('number_line requires finite min < max');
  }
  const w = spec.dimensions?.width ?? 420;
  const h = spec.dimensions?.height ?? 140;
  const padX = 44;
  const spanX = w - padX * 2;
  const y = 78;
  const toX = (val: number): number => padX + ((val - spec.min) / (spec.max - spec.min)) * spanX;
  const parts = [`<line x1="${padX - 18}" y1="${y}" x2="${w - padX + 18}" y2="${y}" stroke="${INK}" stroke-width="2.2" marker-start="url(#arrow)" marker-end="url(#arrow)"/>`];

  const step = spec.step && spec.step > 0 ? spec.step : (spec.max - spec.min) / 4;
  for (let v = spec.min; v <= spec.max + step * 1e-6 && (spec.max - spec.min) / step <= 24; v += step) {
    const tx = toX(v).toFixed(1);
    parts.push(`<line x1="${tx}" y1="${y - 6}" x2="${tx}" y2="${y + 6}" stroke="${INK}" stroke-width="1.6"/>`);
  }
  const shownTicks = spec.tickLabels ?? (spec.showBoundaryNumbers === false ? [] : [spec.min, spec.max]);
  for (const tv of shownTicks) {
    parts.push(svgText(toX(tv), y + 24, tv, { size: 13, fill: MUTED, context: 'number_line.tick' }));
  }
  if (spec.ray) {
    const fx = toX(spec.ray.from);
    const endX = spec.ray.direction === 'right' ? w - padX + 14 : padX - 14;
    parts.push(`<line x1="${fx.toFixed(1)}" y1="${y}" x2="${endX}" y2="${y}" stroke="${ACCENT}" stroke-width="4"/>`);
    parts.push(`<circle cx="${fx.toFixed(1)}" cy="${y}" r="5.5" fill="${spec.ray.inclusive === false ? '#ffffff' : ACCENT}" stroke="${ACCENT}" stroke-width="2.2"/>`);
  }
  for (const pt of spec.points ?? []) {
    const px = toX(pt.value);
    parts.push(`<circle cx="${px.toFixed(1)}" cy="${y}" r="5.5" fill="${pt.open ? '#ffffff' : ACCENT}" stroke="${ACCENT}" stroke-width="2.2"/>`);
    parts.push(svgText(px, y + 24, pt.value, { size: 13, weight: 'bold', context: 'number_line.pointValue' }));
    if (pt.label) parts.push(svgText(px, y - 22, pt.label, { size: 14, weight: 'bold', fill: ACCENT, context: 'number_line.pointLabel' }));
  }
  return wrapSvg(w, h, arrowMarkerDef(), parts.join(''), spec.title);
}

function renderCoordinateAxes(spec: CoordinateAxesTemplateSpec): string {
  const w = spec.dimensions?.width ?? 340;
  const h = spec.dimensions?.height ?? 340;
  const [xMin, xMax] = spec.xRange ?? [-5, 5];
  const [yMin, yMax] = spec.yRange ?? [-5, 5];
  if (xMin >= xMax || yMin >= yMax) throw new Error('coordinate_axes requires xMin < xMax and yMin < yMax');
  const pad = 42;
  const plotW = w - pad * 2;
  const plotH = h - pad * 2;
  const toX = (xv: number): number => pad + ((xv - xMin) / (xMax - xMin)) * plotW;
  const toY = (yv: number): number => pad + ((yMax - yv) / (yMax - yMin)) * plotH;
  const ox = toX(0);
  const oy = toY(0);
  const parts: string[] = [];

  for (let gx = Math.ceil(xMin); gx <= Math.floor(xMax); gx += 1) {
    const xPos = toX(gx).toFixed(1);
    parts.push(`<line x1="${xPos}" y1="${pad}" x2="${xPos}" y2="${h - pad}" stroke="${GRID}" stroke-width="1"/>`);
  }
  for (let gy = Math.ceil(yMin); gy <= Math.floor(yMax); gy += 1) {
    const yPos = toY(gy).toFixed(1);
    parts.push(`<line x1="${pad}" y1="${yPos}" x2="${w - pad}" y2="${yPos}" stroke="${GRID}" stroke-width="1"/>`);
  }
  parts.push(`<line x1="${pad - 12}" y1="${oy.toFixed(1)}" x2="${w - pad + 12}" y2="${oy.toFixed(1)}" stroke="${INK}" stroke-width="2" marker-start="url(#arrow)" marker-end="url(#arrow)"/>`);
  parts.push(`<line x1="${ox.toFixed(1)}" y1="${h - pad + 12}" x2="${ox.toFixed(1)}" y2="${pad - 12}" stroke="${INK}" stroke-width="2" marker-start="url(#arrow)" marker-end="url(#arrow)"/>`);
  parts.push(svgText(w - pad + 24, oy, spec.xLabel ?? 'س', { size: 15, weight: 'bold', context: 'axes.xLabel' }));
  parts.push(svgText(ox, pad - 24, spec.yLabel ?? 'ص', { size: 15, weight: 'bold', context: 'axes.yLabel' }));

  for (const tx of spec.tickLabels?.x ?? []) parts.push(svgText(toX(tx), oy + 16, tx, { size: 12, fill: MUTED, context: 'axes.tickX' }));
  for (const ty of spec.tickLabels?.y ?? []) parts.push(svgText(ox - 16, toY(ty), ty, { size: 12, fill: MUTED, context: 'axes.tickY' }));
  for (const seg of spec.segments ?? []) {
    const dash = seg.dashed ? ' stroke-dasharray="5 4"' : '';
    parts.push(`<line x1="${toX(seg.from[0]).toFixed(1)}" y1="${toY(seg.from[1]).toFixed(1)}" x2="${toX(seg.to[0]).toFixed(1)}" y2="${toY(seg.to[1]).toFixed(1)}" stroke="${ACCENT}" stroke-width="2.2"${dash}/>`);
  }
  for (const pt of spec.points ?? []) {
    const px = toX(pt.x);
    const py = toY(pt.y);
    parts.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="${ACCENT}"/>`);
    if (pt.showCoords) parts.push(svgPointCoordinates(px, py - 14, pt.label ?? '', pt.x, pt.y));
    else if (pt.label) parts.push(svgText(px, py - 14, pt.label, { size: 13, weight: 'bold', context: 'axes.point' }));
  }
  return wrapSvg(w, h, arrowMarkerDef(), parts.join(''), spec.title);
}

function renderResistorGlyph(cx: number, y: number, label: string, valueLabel?: FigureLabelValue): string {
  const zigzag = `M ${cx - 26} ${y} L ${cx - 20} ${y - 7} L ${cx - 12} ${y + 7} L ${cx - 4} ${y - 7} L ${cx + 4} ${y + 7} L ${cx + 12} ${y - 7} L ${cx + 20} ${y + 7} L ${cx + 26} ${y}`;
  return [
    `<rect x="${cx - 26}" y="${y - 9}" width="52" height="18" fill="#ffffff"/>`,
    `<path d="${zigzag}" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`,
    svgText(cx, y - 18, label, { size: 13, weight: 'bold', context: 'circuit.resistorLabel' }),
    svgText(cx, y + 20, valueLabel, { size: 12, fill: MUTED, context: 'circuit.resistorValue' }),
  ].join('');
}

function renderSimpleCircuit(spec: SimpleCircuitTemplateSpec): string {
  if (spec.resistors.length === 0 || spec.resistors.length > 4) throw new Error('simple_circuit expects 1 to 4 resistors');
  const w = spec.dimensions?.width ?? 400;
  const h = spec.dimensions?.height ?? 250;
  const left = 56;
  const right = w - 56;
  const bottomY = h - 48;
  const parts: string[] = [];

  if (spec.topology === 'series') {
    const topY = 74;
    parts.push(`<rect x="${left}" y="${topY}" width="${right - left}" height="${bottomY - topY}" fill="none" stroke="${INK}" stroke-width="2"/>`);
    const span = (right - left) / (spec.resistors.length + 1);
    spec.resistors.forEach((res, idx) => {
      parts.push(renderResistorGlyph(left + span * (idx + 1), topY, res.label, res.valueLabel));
    });
    if (spec.voltmeterLabel) {
      const vx = left + span;
      parts.push(`<polyline points="${vx - 30},${topY} ${vx - 30},${topY - 34} ${vx + 30},${topY - 34} ${vx + 30},${topY}" fill="none" stroke="${ACCENT}" stroke-width="1.6"/>`);
      parts.push(`<circle cx="${vx}" cy="${topY - 34}" r="13" fill="#ffffff" stroke="${ACCENT}" stroke-width="1.8"/>`);
      parts.push(svgText(vx, topY - 34, spec.voltmeterLabel, { size: 12, weight: 'bold', fill: ACCENT, context: 'circuit.voltmeter' }));
    }
  } else {
    const topBranchY = 52;
    const stepY = spec.resistors.length > 1 ? (bottomY - 56 - topBranchY) / (spec.resistors.length - 1) : 0;
    const lastBranchY = topBranchY + stepY * (spec.resistors.length - 1);
    parts.push(`<polyline points="${left},${bottomY} ${left},${topBranchY}" fill="none" stroke="${INK}" stroke-width="2"/>`);
    parts.push(`<polyline points="${right},${bottomY} ${right},${topBranchY}" fill="none" stroke="${INK}" stroke-width="2"/>`);
    parts.push(`<line x1="${left}" y1="${bottomY}" x2="${right}" y2="${bottomY}" stroke="${INK}" stroke-width="2"/>`);
    spec.resistors.forEach((res, idx) => {
      const by = topBranchY + stepY * idx;
      parts.push(`<line x1="${left}" y1="${by}" x2="${right}" y2="${by}" stroke="${INK}" stroke-width="2"/>`);
      parts.push(renderResistorGlyph((left + right) / 2, by, res.label, res.valueLabel));
    });
    if (spec.voltmeterLabel && lastBranchY >= topBranchY) {
      parts.push(`<circle cx="${right - 34}" cy="${topBranchY}" r="12" fill="#ffffff" stroke="${ACCENT}" stroke-width="1.8"/>`);
      parts.push(svgText(right - 34, topBranchY, spec.voltmeterLabel, { size: 12, weight: 'bold', fill: ACCENT, context: 'circuit.voltmeter' }));
    }
  }

  const batX = w * 0.42;
  parts.push(`<rect x="${batX - 10}" y="${bottomY - 14}" width="20" height="28" fill="#ffffff"/>`);
  parts.push(`<line x1="${batX - 6}" y1="${bottomY - 14}" x2="${batX - 6}" y2="${bottomY + 14}" stroke="${INK}" stroke-width="2"/>`);
  parts.push(`<line x1="${batX + 6}" y1="${bottomY - 8}" x2="${batX + 6}" y2="${bottomY + 8}" stroke="${INK}" stroke-width="3.6"/>`);
  parts.push(svgText(batX, bottomY + 24, spec.voltageLabel, { size: 13, weight: 'bold', fill: ACCENT, context: 'circuit.voltage' }));
  if (spec.ammeterLabel) {
    const ax = w * 0.68;
    parts.push(`<circle cx="${ax}" cy="${bottomY}" r="13" fill="#ffffff" stroke="${ACCENT}" stroke-width="1.8"/>`);
    parts.push(svgText(ax, bottomY, spec.ammeterLabel, { size: 12, weight: 'bold', fill: ACCENT, context: 'circuit.ammeter' }));
  }
  return wrapSvg(w, h, '', parts.join(''), spec.title);
}

/** Deterministic SVG factory covering Saudi Qudurat/Tahsili geometry and physics diagrams. */
export function renderFigureTemplateSvg(spec: FigureTemplateSpec): string {
  switch (spec.kind) {
    case 'triangle': return renderTriangle(spec);
    case 'circle': return renderCircle(spec);
    case 'rectangle': return renderRectangle(spec);
    case 'parallel_lines': return renderParallelLines(spec);
    case 'number_line': return renderNumberLine(spec);
    case 'coordinate_axes': return renderCoordinateAxes(spec);
    case 'simple_circuit': return renderSimpleCircuit(spec);
  }
}

/** Builds a factory wrapper enforcing template rendering, sanitizeSvgSource, and validateFigureNumbers. */
export function createBuildValidatedFigureSvg(deps: FigureSvgDeps) {
  return (spec: FigureTemplateSpec, questionText = ''): ValidatedFigureResult => {
    const unsafeErrors = collectUnsafeLabelErrors(spec);
    if (unsafeErrors.length > 0) return { ok: false, svg: '', reasons: unsafeErrors, unexpectedNumbers: [] };
    let rawSvg: string;
    try {
      rawSvg = renderFigureTemplateSvg(spec);
    } catch (err) {
      return { ok: false, svg: '', reasons: [err instanceof Error ? err.message : 'Template render failed'], unexpectedNumbers: [] };
    }
    const sanitized = deps.sanitizeSvgSource(rawSvg);
    if (!sanitized.ok) return { ok: false, svg: '', reasons: sanitized.reasons, unexpectedNumbers: [] };
    const numCheck = deps.validateFigureNumbers(sanitized.sanitizedSvg, { figureFacts: spec.facts, questionText });
    if (!numCheck.valid) {
      return {
        ok: false, svg: '',
        reasons: [`Unexpected unapproved numbers in figure: ${numCheck.unexpectedNumbers.join(', ')}`],
        unexpectedNumbers: numCheck.unexpectedNumbers,
      };
    }
    return {
      ok: true, svg: sanitized.sanitizedSvg, width: sanitized.width, height: sanitized.height,
      svgNumbers: numCheck.svgNumbers, allowedNumbers: numCheck.allowedNumbers,
    };
  };
}
