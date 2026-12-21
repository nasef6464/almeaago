import { useState } from 'react';
import { renderFigureTemplateSvg } from '../utils/figureTemplates/renderTemplates';
import type { FigureTemplateSpec } from '../utils/figureTemplates/types';

type SpecField = { key: string; label: string; get: (spec: FigureTemplateSpec) => string };
type FigurePreset = { id: string; label: string; hint: string; spec: FigureTemplateSpec; fields: readonly SpecField[] };

const syncFacts = (spec: FigureTemplateSpec): FigureTemplateSpec => {
  const values: Array<string | number> = [];
  const visit = (value: unknown, key?: string) => {
    if (key === 'facts' || key === 'kind') return;
    if (typeof value === 'number') values.push(value);
    else if (typeof value === 'string') for (const match of value.matchAll(/-?\d+(?:\.\d+)?/g)) values.push(Number(match[0]));
    else if (Array.isArray(value)) value.forEach((item) => visit(item));
    else if (value && typeof value === 'object') for (const [childKey, child] of Object.entries(value)) visit(child, childKey);
  };
  visit(spec);
  return { ...spec, facts: Array.from(new Set(values)) };
};
const text = (value: unknown) => value === undefined || value === null ? '' : String(value);
const edit = (spec: FigureTemplateSpec, fieldKey: string, value: string): FigureTemplateSpec => {
  if (value.length > 60 || /[<>]/.test(value)) return spec;
  if (spec.kind === 'triangle') {
    if (fieldKey === 'a' || fieldKey === 'b' || fieldKey === 'c') return syncFacts({ ...spec, sides: { ...spec.sides, [fieldKey]: value } });
    if (fieldKey === 'angleA') return syncFacts({ ...spec, angles: { ...spec.angles, A: value } });
  }
  if (spec.kind === 'circle') {
    if (fieldKey === 'radius') return syncFacts({ ...spec, radiusLabel: value });
    if (fieldKey === 'centralAngle') return syncFacts({ ...spec, centralAngleLabel: value });
  }
  if (spec.kind === 'rectangle') {
    if (fieldKey === 'width') return syncFacts({ ...spec, widthLabel: value });
    if (fieldKey === 'height') return syncFacts({ ...spec, heightLabel: value });
    if (fieldKey === 'diagonal') return syncFacts({ ...spec, diagonalLabel: value });
  }
  if (spec.kind === 'parallel_lines') {
    if (fieldKey === 'upperRight') return syncFacts({ ...spec, angles: { ...spec.angles, upperRight: value } });
    if (fieldKey === 'lowerLeft') return syncFacts({ ...spec, angles: { ...spec.angles, lowerLeft: value } });
  }
  if (spec.kind === 'number_line') {
    if ((fieldKey === 'min' || fieldKey === 'max') && Number.isFinite(Number(value))) return syncFacts({ ...spec, [fieldKey]: Number(value) });
  }
  if (spec.kind === 'coordinate_axes' && spec.points && spec.points.length > 1 && (fieldKey === 'x' || fieldKey === 'y') && Number.isFinite(Number(value))) {
    return syncFacts({ ...spec, points: spec.points.map((point, index) => index === 1 ? { ...point, [fieldKey]: Number(value) } : point) });
  }
  if (spec.kind === 'simple_circuit') {
    if (fieldKey === 'voltage') return syncFacts({ ...spec, voltageLabel: value });
    if (fieldKey === 'r1' || fieldKey === 'r2') {
      const index = fieldKey === 'r1' ? 0 : 1;
      return syncFacts({ ...spec, resistors: spec.resistors.map((resistor, i) => i === index ? { ...resistor, valueLabel: value } : resistor) });
    }
  }
  return spec;
};

const FIGURE_PRESETS: readonly FigurePreset[] = [
  { id: 'triangle', label: 'مثلث قائم', hint: 'أضلاع 3 و4 و5 سم', spec: { kind: 'triangle', rightAngle: true, vertices: ['أ', 'ب', 'ج'], sides: { a: '4 سم', b: '3 سم', c: '5 سم' }, angles: { A: '53°' }, facts: [3, 4, 5, 53] }, fields: [
    { key: 'a', label: 'الضلع أ', get: (s) => s.kind === 'triangle' ? text(s.sides?.a) : '' },
    { key: 'b', label: 'الضلع ب', get: (s) => s.kind === 'triangle' ? text(s.sides?.b) : '' },
    { key: 'c', label: 'الوتر ج', get: (s) => s.kind === 'triangle' ? text(s.sides?.c) : '' },
    { key: 'angleA', label: 'الزاوية أ', get: (s) => s.kind === 'triangle' ? text(s.angles?.A) : '' },
  ] },
  { id: 'circle', label: 'دائرة وقطاع', hint: 'نصف قطر 6 سم وزاوية 60°', spec: { kind: 'circle', centerLabel: 'م', radiusLabel: '6 سم', centralAngleLabel: '60°', facts: [6, 60] }, fields: [
    { key: 'radius', label: 'نصف القطر', get: (s) => s.kind === 'circle' ? text(s.radiusLabel) : '' },
    { key: 'centralAngle', label: 'الزاوية المركزية', get: (s) => s.kind === 'circle' ? text(s.centralAngleLabel) : '' },
  ] },
  { id: 'rectangle', label: 'مستطيل', hint: '12 × 5 سم وقطر 13 سم', spec: { kind: 'rectangle', square: false, widthLabel: '12 سم', heightLabel: '5 سم', diagonalLabel: '13 سم', rightAngles: true, facts: [12, 5, 13] }, fields: [
    { key: 'width', label: 'العرض', get: (s) => s.kind === 'rectangle' ? text(s.widthLabel) : '' },
    { key: 'height', label: 'الارتفاع', get: (s) => s.kind === 'rectangle' ? text(s.heightLabel) : '' },
    { key: 'diagonal', label: 'القطر', get: (s) => s.kind === 'rectangle' ? text(s.diagonalLabel) : '' },
  ] },
  { id: 'parallel_lines', label: 'مستقيمان متوازيان', hint: 'زوايا 70° و110°', spec: { kind: 'parallel_lines', angles: { upperRight: '70°', lowerLeft: '110°' }, facts: [70, 110] }, fields: [
    { key: 'upperRight', label: 'الزاوية العلوية', get: (s) => s.kind === 'parallel_lines' ? text(s.angles?.upperRight) : '' },
    { key: 'lowerLeft', label: 'الزاوية السفلية', get: (s) => s.kind === 'parallel_lines' ? text(s.angles?.lowerLeft) : '' },
  ] },
  { id: 'number_line', label: 'خط أعداد', hint: 'من -2 إلى 6', spec: { kind: 'number_line', min: -2, max: 6, step: 2, points: [{ value: 3, label: 'س' }], ray: { from: 3, direction: 'right', inclusive: true }, facts: [-2, 6, 3] }, fields: [
    { key: 'min', label: 'الحد الأدنى', get: (s) => s.kind === 'number_line' ? String(s.min) : '' },
    { key: 'max', label: 'الحد الأعلى', get: (s) => s.kind === 'number_line' ? String(s.max) : '' },
  ] },
  { id: 'coordinate_axes', label: 'محاور إحداثية', hint: 'النقطة أ(3، 4)', spec: { kind: 'coordinate_axes', xRange: [-4, 4], yRange: [-4, 4], points: [{ x: 0, y: 0, label: 'و' }, { x: 3, y: 4, label: 'أ', showCoords: true }], segments: [{ from: [0, 0], to: [3, 4], dashed: false }], facts: [3, 4] }, fields: [
    { key: 'x', label: 'إحداثي س', get: (s) => s.kind === 'coordinate_axes' ? text(s.points?.[1]?.x) : '' },
    { key: 'y', label: 'إحداثي ص', get: (s) => s.kind === 'coordinate_axes' ? text(s.points?.[1]?.y) : '' },
  ] },
  { id: 'simple_circuit', label: 'دائرة كهربائية', hint: 'مقاومتان 4 و6 أوم على التوازي', spec: { kind: 'simple_circuit', topology: 'parallel', voltageLabel: '12 V', resistors: [{ label: 'م₁', valueLabel: '4 Ω' }, { label: 'م₂', valueLabel: '6 Ω' }], ammeterLabel: 'A', voltmeterLabel: 'V', facts: [12, 4, 6] }, fields: [
    { key: 'voltage', label: 'الجهد', get: (s) => s.kind === 'simple_circuit' ? text(s.voltageLabel) : '' },
    { key: 'r1', label: 'المقاومة 1', get: (s) => s.kind === 'simple_circuit' ? text(s.resistors[0]?.valueLabel) : '' },
    { key: 'r2', label: 'المقاومة 2', get: (s) => s.kind === 'simple_circuit' ? text(s.resistors[1]?.valueLabel) : '' },
  ] },
];

const svgDataUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

async function svgToPngDataUrl(svg: string): Promise<string> {
  const image = new Image();
  const objectUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    image.src = objectUrl;
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('تعذر تجهيز الرسم.')); });
    const width = Math.max(1, image.naturalWidth || 960);
    const height = Math.max(1, image.naturalHeight || 540);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('تعذر تجهيز الرسم.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function QuestionFigureLibrary({ onInsert }: { onInsert: (dataUrl: string) => void | Promise<void> }) {
  const [specs, setSpecs] = useState<Record<string, FigureTemplateSpec>>(() => Object.fromEntries(FIGURE_PRESETS.map((preset) => [preset.id, preset.spec])));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function insert(preset: FigurePreset) {
    if (busy) return;
    setBusy(preset.id); setError(''); setMessage('');
    try {
      const png = await svgToPngDataUrl(renderFigureTemplateSvg(specs[preset.id]));
      await onInsert(png);
      setMessage('تم تجهيز رسم «' + preset.label + '» وإرساله للتحقق والرفع.');
    } catch {
      setError('تعذر تجهيز رسم «' + preset.label + '». جرّب قالبًا آخر أو استخدم لوحة الرسم.');
    } finally { setBusy(''); }
  }
  return (
    <details data-testid="question-figure-library" className="rounded-xl border border-violet-200 bg-violet-50/40 p-3">
      <summary className="cursor-pointer text-sm font-black text-violet-900">مكتبة الرسومات — 7 قوالب علمية قابلة للتعديل</summary>
      <p className="mt-2 text-xs text-slate-700">اختر قالبًا أو عدّل قيمه ثم أدرجه؛ سيُحوَّل تلقائيًا إلى صورة PNG ويُرسل عبر مسار التحقق والرفع نفسه.</p>
      {error ? <p role="alert" className="mt-2 text-xs font-bold text-red-700">{error}</p> : null}
      {message ? <p role="status" className="mt-2 text-xs font-bold text-emerald-700">{message}</p> : null}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {FIGURE_PRESETS.map((preset) => {
          const spec = specs[preset.id];
          return (
            <article key={preset.id} className="rounded-xl border bg-white p-2 shadow-xs">
              <img src={svgDataUrl(renderFigureTemplateSvg(spec))} alt={'رسم ' + preset.label} className="h-28 w-full object-contain" />
              <div className="mt-1 text-xs font-black text-slate-900">{preset.label}</div>
              <div className="text-[11px] text-slate-600">{preset.hint}</div>
              <details className="mt-2 rounded-lg border border-slate-200 p-2">
                <summary className="cursor-pointer text-[11px] font-bold text-slate-800">تعديل قيم القالب</summary>
                <div className="mt-2 grid gap-2">
                  {preset.fields.map((field) => (
                    <label key={field.key} className="text-[11px] font-bold text-slate-700">{field.label}
                      <input aria-label={'تعديل ' + preset.label + ': ' + field.label} value={field.get(spec)} onChange={(event) => setSpecs((prev) => ({ ...prev, [preset.id]: edit(prev[preset.id], field.key, event.target.value) }))} className="mt-1 w-full rounded-lg border p-1.5 text-xs" />
                    </label>
                  ))}
                  <button type="button" onClick={() => setSpecs((prev) => ({ ...prev, [preset.id]: preset.spec }))} className="text-[11px] font-bold text-violet-800 underline">استعادة القيم الأصلية</button>
                </div>
              </details>
              <button type="button" disabled={Boolean(busy)} onClick={() => void insert(preset)} aria-label={'إدراج رسم ' + preset.label} className="mt-2 w-full rounded-lg bg-violet-700 px-2 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                {busy === preset.id ? 'جاري التجهيز...' : 'إدراج الرسم'}
              </button>
            </article>
          );
        })}
      </div>
    </details>
  );
}
