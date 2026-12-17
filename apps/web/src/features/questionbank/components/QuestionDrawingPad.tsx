import React, { useEffect, useRef, useState } from 'react';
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
  X,
} from 'lucide-react';

export type DrawingMode =
  | 'freehand'
  | 'line'
  | 'arrow'
  | 'rectangle'
  | 'circle'
  | 'angle'
  | 'triangle'
  | 'axes'
  | 'resistor'
  | 'hexagon'
  | 'text';

interface Point {
  x: number;
  y: number;
}

export interface QuestionDrawingPadProps {
  onInsertImage: (dataUrl: string) => void;
  onClose?: () => void;
}

const CANVAS_WIDTH = 720;
const CANVAS_HEIGHT = 360;
const MAX_UNDO_STEPS = 15;

const QUICK_LABELS = ['س', 'ص', 'ع', 'θ', '90°', '60°', 'F⃗', 'v⃗', 'Ω', 'Δ', '→', '⇌'];

const modes: Array<{ id: DrawingMode; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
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

const getCanvasPoint = (canvas: HTMLCanvasElement, event: React.PointerEvent<HTMLCanvasElement>): Point => {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
};

const drawBackgroundGrid = (context: CanvasRenderingContext2D, width: number, height: number) => {
  context.save();
  context.strokeStyle = '#e2e8f0';
  context.lineWidth = 1;
  const step = 30;
  for (let x = step; x < width; x += step) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = step; y < height; y += step) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  context.restore();
};

const prepareCanvas = (canvas: HTMLCanvasElement, withGrid = false) => {
  const context = canvas.getContext('2d');
  if (!context) return;

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (withGrid) {
    drawBackgroundGrid(context, canvas.width, canvas.height);
  }
  context.strokeStyle = '#0f172a';
  context.lineWidth = 4;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.font = '700 28px Arial, Tahoma, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
};

const drawArrowHead = (context: CanvasRenderingContext2D, start: Point, end: Point) => {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const size = 16;

  context.moveTo(end.x, end.y);
  context.lineTo(end.x - size * Math.cos(angle - Math.PI / 6), end.y - size * Math.sin(angle - Math.PI / 6));
  context.moveTo(end.x, end.y);
  context.lineTo(end.x - size * Math.cos(angle + Math.PI / 6), end.y - size * Math.sin(angle + Math.PI / 6));
};

export const QuestionDrawingPad: React.FC<QuestionDrawingPadProps> = ({ onInsertImage, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotRef = useRef<ImageData | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [mode, setMode] = useState<DrawingMode>('line');
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPoint, setStartPoint] = useState<Point | null>(null);
  const [textLabel, setTextLabel] = useState('س');
  const [strokeColor, setStrokeColor] = useState('#0f172a');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [showGrid, setShowGrid] = useState(false);
  const [pasteNotice, setPasteNotice] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    prepareCanvas(canvas, false);
  }, []);

  const pushUndoSnapshot = (canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) => {
    const snap = context.getImageData(0, 0, canvas.width, canvas.height);
    const next = [...undoStackRef.current, snap].slice(-MAX_UNDO_STEPS);
    undoStackRef.current = next;
    setUndoCount(next.length);
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || undoStackRef.current.length === 0) return;
    const previous = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    setUndoCount(undoStackRef.current.length);
    context.putImageData(previous, 0, 0);
  };

  const handleToggleGrid = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const nextGrid = !showGrid;
    setShowGrid(nextGrid);
    if (undoStackRef.current.length === 0) {
      prepareCanvas(canvas, nextGrid);
    } else if (nextGrid) {
      pushUndoSnapshot(canvas, context);
      drawBackgroundGrid(context, canvas.width, canvas.height);
    }
  };

  const drawImageToCanvas = (file: File) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      pushUndoSnapshot(canvas, context);
      const scale = Math.min(canvas.width / img.width, canvas.height / img.height, 1);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (canvas.width - drawW) / 2;
      const dy = (canvas.height - drawH) / 2;
      context.drawImage(img, dx, dy, drawW, drawH);
      URL.revokeObjectURL(url);
      setPasteNotice('تم لصق الصورة على اللوحة — يمكنك الرسم أو إضافة الرموز فوقها.');
      window.setTimeout(() => setPasteNotice(''), 3000);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const handlePasteOnCanvas = (event: React.ClipboardEvent) => {
    const items = Array.from(event.clipboardData?.items || []);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (!imageItem) return;
    const file = imageItem.getAsFile();
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    drawImageToCanvas(file);
  };

  const drawShape = (point: Point) => {
    const canvas = canvasRef.current;
    const start = startPoint;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || !start || !snapshotRef.current) return;

    context.putImageData(snapshotRef.current, 0, 0);
    context.strokeStyle = strokeColor;
    context.fillStyle = strokeColor;
    context.lineWidth = strokeWidth;
    context.beginPath();

    if (mode === 'line' || mode === 'arrow') {
      context.moveTo(start.x, start.y);
      context.lineTo(point.x, point.y);
      if (mode === 'arrow') {
        drawArrowHead(context, start, point);
      }
    }

    if (mode === 'axes') {
      const minX = Math.min(start.x, point.x);
      const maxX = Math.max(start.x, point.x);
      const minY = Math.min(start.y, point.y);
      const maxY = Math.max(start.y, point.y);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      context.moveTo(minX, cy);
      context.lineTo(maxX, cy);
      drawArrowHead(context, { x: minX, y: cy }, { x: maxX, y: cy });
      context.moveTo(cx, maxY);
      context.lineTo(cx, minY);
      drawArrowHead(context, { x: cx, y: maxY }, { x: cx, y: minY });
    }

    if (mode === 'triangle') {
      context.moveTo(start.x, start.y);
      context.lineTo(start.x, point.y);
      context.lineTo(point.x, point.y);
      context.closePath();
    }

    if (mode === 'rectangle') {
      context.rect(start.x, start.y, point.x - start.x, point.y - start.y);
    }

    if (mode === 'circle') {
      const radius = Math.hypot(point.x - start.x, point.y - start.y);
      context.arc(start.x, start.y, radius, 0, Math.PI * 2);
    }

    if (mode === 'angle') {
      context.moveTo(start.x, start.y);
      context.lineTo(point.x, point.y);
      context.moveTo(start.x, start.y);
      context.lineTo(start.x + Math.abs(point.x - start.x), start.y);
    }

    if (mode === 'resistor') {
      const dx = point.x - start.x;
      const dy = point.y - start.y;
      const len = Math.hypot(dx, dy);
      if (len > 10) {
        const ux = dx / len;
        const uy = dy / len;
        const px = -uy;
        const py = ux;
        const lead = len * 0.22;
        const body = len * 0.56;
        const teeth = 6;
        const amp = Math.min(18, len * 0.14);
        context.moveTo(start.x, start.y);
        context.lineTo(start.x + ux * lead, start.y + uy * lead);
        for (let i = 1; i <= teeth; i++) {
          const dist = lead + (body * (i - 0.5)) / teeth;
          const sign = i % 2 === 1 ? 1 : -1;
          context.lineTo(start.x + ux * dist + px * amp * sign, start.y + uy * dist + py * amp * sign);
        }
        context.lineTo(start.x + ux * (lead + body), start.y + uy * (lead + body));
        context.lineTo(point.x, point.y);
      }
    }

    if (mode === 'hexagon') {
      const radius = Math.hypot(point.x - start.x, point.y - start.y);
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const hx = start.x + radius * Math.cos(angle);
        const hy = start.y + radius * Math.sin(angle);
        if (i === 0) context.moveTo(hx, hy);
        else context.lineTo(hx, hy);
      }
      context.closePath();
    }

    context.stroke();
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const point = getCanvasPoint(canvas, event);
    context.strokeStyle = strokeColor;
    context.fillStyle = strokeColor;
    context.lineWidth = strokeWidth;

    if (mode === 'text') {
      pushUndoSnapshot(canvas, context);
      const label = textLabel.trim() || 'س';
      context.font = '700 28px Arial, Tahoma, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label, point.x, point.y);
      return;
    }

    pushUndoSnapshot(canvas, context);
    setIsDrawing(true);
    setStartPoint(point);
    snapshotRef.current = context.getImageData(0, 0, canvas.width, canvas.height);
    canvas.setPointerCapture(event.pointerId);

    if (mode === 'freehand') {
      context.beginPath();
      context.moveTo(point.x, point.y);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const point = getCanvasPoint(canvas, event);
    if (mode === 'freehand') {
      context.lineTo(point.x, point.y);
      context.stroke();
      return;
    }

    drawShape(point);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    setIsDrawing(false);
    setStartPoint(null);
    snapshotRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    undoStackRef.current = [];
    setUndoCount(0);
    prepareCanvas(canvas, showGrid);
  };

  const handleInsert = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onInsertImage(canvas.toDataURL('image/png'));
  };

  return (
    <div
      className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-sm"
      data-testid="question-editor-drawing-pad"
      dir="rtl"
      onPaste={handlePasteOnCanvas}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white font-black text-xs">
            📐
          </span>
          <div>
            <h4 className="text-sm font-black text-slate-900">محرر الرسم للرياضيات والفيزياء والكيمياء</h4>
            <p className="text-[11px] font-bold text-slate-500">
              ارسم الأشكال أو المحاور أو الدوائر أو الصق صورة (Ctrl+V) للرسم فوقها ثم أدرجها للسؤال
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-800"
            title="إغلاق لوحة الرسم"
          >
            <X size={16} />
          </button>
        )}
      </div>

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
            onClick={handleInsert}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition cursor-pointer"
            data-testid="question-editor-insert-drawing"
          >
            <ImagePlus className="h-4 w-4" />
            إدراج كصورة للسؤال
          </button>
        </div>
      </div>

      {mode === 'text' && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-indigo-100 bg-white p-2">
          <input
            value={textLabel}
            onChange={(event) => setTextLabel(event.target.value)}
            maxLength={16}
            className="h-8 w-28 rounded-lg border border-indigo-300 bg-indigo-50/40 px-2 text-center text-xs font-black text-indigo-900 outline-none focus:ring-2 focus:ring-indigo-400"
            placeholder="س، ص، 90°"
            aria-label="نص الرمز الرياضي"
          />
          {QUICK_LABELS.map((lbl) => (
            <button
              key={lbl}
              type="button"
              onClick={() => setTextLabel(lbl)}
              className={`rounded-lg border px-2 py-1 text-xs font-black cursor-pointer ${
                textLabel === lbl
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      )}

      {pasteNotice && (
        <p role="status" className="mb-2 text-xs font-bold text-emerald-700">
          {pasteNotice}
        </p>
      )}

      <div
        tabIndex={0}
        className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-inner focus:border-indigo-400 focus:outline-none"
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className="block aspect-[2/1] w-full touch-none cursor-crosshair bg-white"
          data-testid="question-editor-drawing-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>

      <div className="mt-2.5 flex items-center gap-2 text-xs font-bold text-slate-500">
        <MousePointer2 className="h-3.5 w-3.5 text-indigo-500" />
        <span>
          اضغط على اللوحة والصق صورة (`Ctrl+V`) للرسم عليها، أو اختر أداة واسحب. في وضع الكتابة اختر رمزًا واضغط مكانه.
        </span>
      </div>
    </div>
  );
};
