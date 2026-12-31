import type React from 'react';
import type { DrawingMode } from '../utils/figureAuthoring/figureGeometry';
import {
    Activity,
    Circle,
    Eraser,
    Grid,
    Hexagon,
    ImagePlus,
    Minus,
    MousePointer2,
    Move,
    Pencil,
    RotateCcw,
    Square,
    TextCursorInput,
    Triangle,
    TriangleRight,
} from 'lucide-react';

export const modes: Array<{ id: DrawingMode; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'freehand', label: 'رسم حر', Icon: Pencil },
  { id: 'line', label: 'خط مستقيم', Icon: Minus },
  { id: 'arrow', label: 'متجه / سهم', Icon: MousePointer2 },
  { id: 'axes', label: 'محاور س/ص', Icon: Move },
  { id: 'triangle', label: 'مثلث قائم', Icon: Triangle },
  { id: 'rectangle', label: 'مستطيل / مربع', Icon: Square },
  { id: 'circle', label: 'دائرة', Icon: Circle },
  { id: 'angle', label: 'زاوية هندسية', Icon: TriangleRight },
  { id: 'resistor', label: 'مقاومة (فيزياء)', Icon: Activity },
  { id: 'hexagon', label: 'سداسي / بنزين', Icon: Hexagon },
  { id: 'text', label: 'رمز / كتابة', Icon: TextCursorInput },
];

interface DrawingToolbarProps {
  mode: DrawingMode;
  setMode: (mode: DrawingMode) => void;
  showGrid: boolean;
  handleToggleGrid: () => void;
  strokeColor: string;
  setStrokeColor: (color: string) => void;
  strokeWidth: number;
  setStrokeWidth: (width: number) => void;
  undoCount: number;
  handleUndo: () => void;
  handleClear: () => void;
  exportBusy: boolean;
  handleInsert: () => Promise<void>;
  optionNumber?: number;
}

export function DrawingToolbar({
  mode, setMode, showGrid, handleToggleGrid, strokeColor, setStrokeColor,
  strokeWidth, setStrokeWidth, undoCount, handleUndo, handleClear, exportBusy,
  handleInsert, optionNumber,
}: DrawingToolbarProps) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {modes.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-black transition cursor-pointer ${
              mode === id
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            title={label}
            aria-label={label}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleToggleGrid}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-black cursor-pointer ${
            showGrid
              ? 'border-indigo-400 bg-indigo-100 text-indigo-800'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
          title="شبكة إحداثية"
        >
          <Grid className="h-3.5 w-3.5" />
          <span>شبكة</span>
        </button>

        <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1 text-xs font-black text-slate-700">
          <span>اللون:</span>
          <input
            type="color"
            value={strokeColor}
            onChange={(event) => setStrokeColor(event.target.value)}
            className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
            aria-label="لون الرسم"
          />
        </label>

        <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1 text-xs font-black text-slate-700">
          <span>السُّمك:</span>
          <select
            value={strokeWidth}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            className="text-xs font-black bg-transparent border-0 outline-none cursor-pointer"
          >
            <option value="2">رفيع (2px)</option>
            <option value="4">متوسط (4px)</option>
            <option value="6">عريض (6px)</option>
          </select>
        </label>

        <button
          type="button"
          onClick={handleUndo}
          disabled={undoCount === 0}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          title="تراجع عن آخر خطوة"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          تراجع
        </button>

        <button
          type="button"
          onClick={handleClear}
          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 cursor-pointer"
          title="مسح الكانفاس بالكامل"
        >
          <Eraser className="h-3.5 w-3.5" />
          مسح
        </button>

        <button
          type="button"
          onClick={()=>void handleInsert()}
          disabled={exportBusy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition cursor-pointer"
          data-testid="question-editor-insert-drawing"
        >
          <ImagePlus className="h-4 w-4" />
          {exportBusy?'جارٍ إعداد الصورة…':optionNumber?'إدراج كصورة للخيار '+optionNumber:'إدراج كصورة للسؤال'}
        </button>
      </div>
    </div>
  );
}
