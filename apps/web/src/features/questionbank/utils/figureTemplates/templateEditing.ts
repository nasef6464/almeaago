import type { FigureTemplateSpec } from './types';

type DigitNormalizer = (value: string) => string;
export type FigureTemplateEditResult = { ok: true; spec: FigureTemplateSpec } | { ok: false; message: string };

function syncFacts(spec: FigureTemplateSpec, normalizeDigits: DigitNormalizer): FigureTemplateSpec {
  const values: Array<string | number> = [];
  const visit = (value: unknown, key?: string) => {
    if (key === 'facts' || key === 'kind') return;
    if (typeof value === 'number') values.push(value);
    else if (typeof value === 'string') {
      for (const match of normalizeDigits(value).matchAll(/-?\d+(?:\.\d+)?/g)) values.push(Number(match[0]));
    } else if (Array.isArray(value)) value.forEach((item) => visit(item));
    else if (value && typeof value === 'object') for (const [childKey, child] of Object.entries(value)) visit(child, childKey);
  };
  visit(spec);
  return { ...spec, facts: Array.from(new Set(values)) };
}

export function parseFigureNumber(value: string, normalizeDigits: DigitNormalizer): number | null {
  const normalized = normalizeDigits(value.trim()).replace(/^−/, '-');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const numeric = Number(normalized);
  return Number.isFinite(numeric) ? numeric : null;
}

export function editFigureTemplateField(spec: FigureTemplateSpec, fieldKey: string, value: string, normalizeDigits: DigitNormalizer): FigureTemplateEditResult {
  if (value.length > 60 || /[<>]/.test(value)) return { ok: false, message: 'اكتب قيمة أو نصًا صالحًا للرسم دون علامات HTML.' };
  const done = (next: FigureTemplateSpec): FigureTemplateEditResult => ({ ok: true, spec: syncFacts(next, normalizeDigits) });
  const invalidNumber: FigureTemplateEditResult = { ok: false, message: 'أدخل رقمًا صحيح الصياغة بالأرقام العربية أو الإنجليزية.' };
  if (spec.kind === 'triangle') {
    if (fieldKey === 'a' || fieldKey === 'b' || fieldKey === 'c') return done({ ...spec, sides: { ...spec.sides, [fieldKey]: value } });
    if (fieldKey === 'angleA') return done({ ...spec, angles: { ...spec.angles, A: value } });
  }
  if (spec.kind === 'circle') {
    if (fieldKey === 'radius') return done({ ...spec, radiusLabel: value });
    if (fieldKey === 'centralAngle') return done({ ...spec, centralAngleLabel: value });
  }
  if (spec.kind === 'rectangle') {
    if (fieldKey === 'width') return done({ ...spec, widthLabel: value });
    if (fieldKey === 'height') return done({ ...spec, heightLabel: value });
    if (fieldKey === 'diagonal') return done({ ...spec, diagonalLabel: value });
  }
  if (spec.kind === 'parallel_lines') {
    if (fieldKey === 'upperRight') return done({ ...spec, angles: { ...spec.angles, upperRight: value } });
    if (fieldKey === 'lowerLeft') return done({ ...spec, angles: { ...spec.angles, lowerLeft: value } });
  }
  if (spec.kind === 'number_line' && (fieldKey === 'min' || fieldKey === 'max')) {
    const number = parseFigureNumber(value, normalizeDigits);
    if (number === null) return invalidNumber;
    const next = { ...spec, [fieldKey]: number };
    const landmarks = [...(spec.points ?? []).map((point) => point.value), ...(spec.ray ? [spec.ray.from] : []), ...(spec.tickLabels ?? [])];
    if (next.min >= next.max || !Number.isFinite(next.max - next.min) || landmarks.some((point) => point < next.min || point > next.max)) {
      return { ok: false, message: 'الحد الأدنى يجب أن يكون أصغر من الأعلى وأن يشمل النطاق النقاط المرسومة.' };
    }
    return done(next);
  }
  if (spec.kind === 'coordinate_axes' && spec.points && spec.points.length > 1 && (fieldKey === 'x' || fieldKey === 'y')) {
    const number = parseFigureNumber(value, normalizeDigits);
    if (number === null) return invalidNumber;
    const range = fieldKey === 'x' ? spec.xRange ?? [-5, 5] : spec.yRange ?? [-5, 5];
    if (number < range[0] || number > range[1]) return { ok: false, message: 'الإحداثي خارج حدود المحور المعروض.' };
    const original = spec.points[1];
    const updated = { ...original, [fieldKey]: number };
    if (spec.points.some((point, index) => index !== 1 && point.x === updated.x && point.y === updated.y)) {
      return { ok: false, message: 'اختر إحداثيًا يميز النقطة عن بقية نقاط الرسم.' };
    }
    const updateEndpoint = (endpoint: readonly [number, number]): readonly [number, number] =>
      endpoint[0] === original.x && endpoint[1] === original.y ? [updated.x, updated.y] : endpoint;
    return done({
      ...spec,
      points: spec.points.map((point, index) => index === 1 ? updated : point),
      segments: spec.segments?.map((segment) => ({ ...segment, from: updateEndpoint(segment.from), to: updateEndpoint(segment.to) })),
    });
  }
  if (spec.kind === 'simple_circuit') {
    if (fieldKey === 'voltage') return done({ ...spec, voltageLabel: value });
    if (fieldKey === 'r1' || fieldKey === 'r2') {
      const index = fieldKey === 'r1' ? 0 : 1;
      return done({ ...spec, resistors: spec.resistors.map((resistor, i) => i === index ? { ...resistor, valueLabel: value } : resistor) });
    }
  }
  return { ok: false, message: 'هذا الحقل غير متاح للتعديل.' };
}
