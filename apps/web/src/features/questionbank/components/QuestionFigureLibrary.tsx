import { useState } from 'react';
import { renderFigureTemplateSvg } from '../utils/figureTemplates/renderTemplates';
import type { FigureTemplateSpec } from '../utils/figureTemplates/types';

type FigurePreset = { id: string; label: string; hint: string; spec: FigureTemplateSpec };

const FIGURE_PRESETS: readonly FigurePreset[] = [
  { id: 'triangle', label: 'مثلث قائم', hint: 'أضلاع 3 و4 و5 سم', spec: { kind: 'triangle', rightAngle: true, vertices: ['أ', 'ب', 'ج'], sides: { a: '4 سم', b: '3 سم', c: '5 سم' }, angles: { A: '53°' }, facts: [3, 4, 5, 53] } },
  { id: 'circle', label: 'دائرة وقطاع', hint: 'نصف قطر 6 سم وزاوية 60°', spec: { kind: 'circle', centerLabel: 'م', radiusLabel: '6 سم', centralAngleLabel: '60°', facts: [6, 60] } },
  { id: 'rectangle', label: 'مستطيل', hint: '12 × 5 سم وقطر 13 سم', spec: { kind: 'rectangle', square: false, widthLabel: '12 سم', heightLabel: '5 سم', diagonalLabel: '13 سم', rightAngles: true, facts: [12, 5, 13] } },
  { id: 'parallel_lines', label: 'مستقيمان متوازيان', hint: 'زوايا 70° و110°', spec: { kind: 'parallel_lines', angles: { upperRight: '70°', lowerLeft: '110°' }, facts: [70, 110] } },
  { id: 'number_line', label: 'خط أعداد', hint: 'من -2 إلى 6', spec: { kind: 'number_line', min: -2, max: 6, step: 2, points: [{ value: 3, label: 'س' }], ray: { from: 3, direction: 'right', inclusive: true }, facts: [-2, 6, 3] } },
  { id: 'coordinate_axes', label: 'محاور إحداثية', hint: 'النقطة أ(3، 4)', spec: { kind: 'coordinate_axes', xRange: [-4, 4], yRange: [-4, 4], points: [{ x: 0, y: 0, label: 'و' }, { x: 3, y: 4, label: 'أ', showCoords: true }], segments: [{ from: [0, 0], to: [3, 4], dashed: false }], facts: [3, 4] } },
  { id: 'simple_circuit', label: 'دائرة كهربائية', hint: 'مقاومتان 4 و6 أوم على التوازي', spec: { kind: 'simple_circuit', topology: 'parallel', voltageLabel: '12 V', resistors: [{ label: 'م₁', valueLabel: '4 Ω' }, { label: 'م₂', valueLabel: '6 Ω' }], ammeterLabel: 'A', voltmeterLabel: 'V', facts: [12, 4, 6] } },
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
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function insert(preset: FigurePreset) {
    if (busy) return;
    setBusy(preset.id); setError(''); setMessage('');
    try {
      const png = await svgToPngDataUrl(renderFigureTemplateSvg(preset.spec));
      await onInsert(png);
      setMessage('تم تجهيز رسم «' + preset.label + '» وإرساله للتحقق والرفع.');
    } catch {
      setError('تعذر تجهيز رسم «' + preset.label + '». جرّب قالبًا آخر أو استخدم لوحة الرسم.');
    } finally { setBusy(''); }
  }
  return (
    <details data-testid="question-figure-library" className="rounded-xl border border-violet-200 bg-violet-50/40 p-3">
      <summary className="cursor-pointer text-sm font-black text-violet-900">مكتبة الرسومات — 7 قوالب علمية جاهزة</summary>
      <p className="mt-2 text-xs text-slate-700">اختر قالبًا ثم أدرجه؛ سيُحوَّل تلقائيًا إلى صورة PNG ويُرسل عبر مسار التحقق والرفع نفسه.</p>
      {error ? <p role="alert" className="mt-2 text-xs font-bold text-red-700">{error}</p> : null}
      {message ? <p role="status" className="mt-2 text-xs font-bold text-emerald-700">{message}</p> : null}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {FIGURE_PRESETS.map((preset) => (
          <article key={preset.id} className="rounded-xl border bg-white p-2 shadow-xs">
            <img src={svgDataUrl(renderFigureTemplateSvg(preset.spec))} alt={'رسم ' + preset.label} className="h-28 w-full object-contain" />
            <div className="mt-1 text-xs font-black text-slate-900">{preset.label}</div>
            <div className="text-[11px] text-slate-600">{preset.hint}</div>
            <button type="button" disabled={Boolean(busy)} onClick={() => void insert(preset)} aria-label={'إدراج رسم ' + preset.label} className="mt-2 w-full rounded-lg bg-violet-700 px-2 py-1.5 text-xs font-bold text-white disabled:opacity-50">
              {busy === preset.id ? 'جاري التجهيز...' : 'إدراج الرسم'}
            </button>
          </article>
        ))}
      </div>
    </details>
  );
}
