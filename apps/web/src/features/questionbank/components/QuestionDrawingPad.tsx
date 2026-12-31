import { CANVAS_HEIGHT, CANVAS_WIDTH, paintGeometry, drawCanvasGeometry, drawBackgroundGrid, getCanvasPoint, prepareCanvas, type Point, type DrawingMode } from './questionCanvas';
import React, { useEffect, useRef, useState } from 'react';
import { DrawingLabelLayer } from './DrawingLabelLayer';
import { QuestionFormulaComposer, QuestionTextTools } from './QuestionFormulaComposer';
import { validateFigureLabel, serializeFigureScene, parseFigureScene, MAX_LABELS, MAX_SHAPES, type FigureShape, type FigureLabel } from '../utils/figureAuthoring/figureScene';
import type { NumericStyle, QuestionMathDirection } from '../../../shared/questionPresentation';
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



export interface QuestionDrawingPadProps {
  onInsertImage: (dataUrl: string) => void | Promise<void>;
  onClose?: () => void;
}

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

export const QuestionDrawingPad: React.FC<QuestionDrawingPadProps> = ({ onInsertImage, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const background=useRef<HTMLCanvasElement|null>(null);
  const shapes=useRef<FigureShape[]>([]);
  const [shapeIndex,selectShape]=useState(-1);
  const [adjusting,setAdjusting]=useState(false);
  const undoStackRef=useRef<{base:HTMLCanvasElement|null;shapes:FigureShape[];labels:FigureLabel[]}[]>([]);
  const labelsRef=useRef<FigureLabel[]>([]);
  const [labels,setLabelsState]=useState<FigureLabel[]>([]);
  const setLabels=(next:FigureLabel[])=>{labelsRef.current=next;setLabelsState(next);};
  const layerRef=useRef<HTMLDivElement>(null);
  const [selected,setSelected]=useState<string|null>(null);
  const [labelKind,setLabelKind]=useState<'text'|'math'>('text');
  const [labelDirection,setLabelDirection]=useState<QuestionMathDirection>('rtl');
  const [numericStyle,setNumericStyle]=useState<NumericStyle>('context');
  const [labelSize,setLabelSize]=useState(28);
  const [textStyle,setTextStyle]=useState({bold:true,italic:false,underline:false});
  const [formulaOpen,setFormulaOpen]=useState(false);
  const [exportBusy,setExportBusy]=useState(false);
  const [sceneError,setSceneError]=useState('');
  const sceneInput=useRef<HTMLInputElement>(null);
  const [undoCount, setUndoCount] = useState(0);
  const [mode, setMode] = useState<DrawingMode>('line');
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPoint, setStartPoint] = useState<Point | null>(null);
  const [textLabel, setTextLabel] = useState('س');
  const [strokeColor, setStrokeColor] = useState('#0f172a');
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [showGrid, setShowGrid] = useState(false);
  const [pasteNotice, setPasteNotice] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    prepareCanvas(canvas, false);
  }, []);

  const redraw=(grid=showGrid) => {
    const canvas=canvasRef.current,ctx=canvas?.getContext('2d');
    if(!canvas||!ctx)return;
    prepareCanvas(canvas,false);
    if(background.current)ctx.drawImage(background.current,0,0);
    if(grid)drawBackgroundGrid(ctx,canvas.width,canvas.height);
    paintGeometry(ctx,shapes.current);
  };
  const copyBackground=()=>{
    const layer=document.createElement('canvas');layer.width=CANVAS_WIDTH;layer.height=CANVAS_HEIGHT;
    const ctx=layer.getContext('2d')!;
    if(background.current)ctx.drawImage(background.current,0,0);
    background.current=layer;
    return ctx;
  };
  const pushUndoSnapshot = () => {
    undoStackRef.current=[...undoStackRef.current,{base:background.current,shapes:shapes.current,labels:labelsRef.current}].slice(-MAX_UNDO_STEPS);
    setUndoCount(undoStackRef.current.length);
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || undoStackRef.current.length === 0) return;
    const previous = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    setUndoCount(undoStackRef.current.length);
    background.current=previous.base;shapes.current=previous.shapes;
    setLabels(previous.labels);setSelected(null);selectShape(-1);redraw();
  };

  const handleToggleGrid = () => {
    setShowGrid(!showGrid);redraw(!showGrid);
  };

  const drawImageToCanvas = (file: File) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      pushUndoSnapshot();
      const scale = Math.min(canvas.width / img.width, canvas.height / img.height, 1);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (canvas.width - drawW) / 2;
      const dy = (canvas.height - drawH) / 2;
      copyBackground().drawImage(img,dx,dy,drawW,drawH);redraw();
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
    if (!canvas || !context || !start) return;
    redraw();
    context.strokeStyle = strokeColor;
    context.fillStyle = strokeColor;
    context.lineWidth = strokeWidth;
    context.beginPath();

    drawCanvasGeometry(context,mode,start,point);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if(exportBusy||isDrawing)return;
    setAdjusting(false);
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const point = getCanvasPoint(canvas, event);
    context.strokeStyle = strokeColor;
    context.fillStyle = strokeColor;
    context.lineWidth = strokeWidth;

    if (mode === 'text') {
      if(labelsRef.current.length>=MAX_LABELS){setSceneError('بلغ الرسم الحد الأقصى للنصوص.');return;}
      const label:FigureLabel={id:crypto.randomUUID(),kind:labelKind,source:textLabel.trim(),x:point.x,y:point.y,size:labelSize,color:strokeColor,direction:labelDirection,numericStyle,...(labelKind==="text"?{textStyle}:{})};
      if(!validateFigureLabel(label)){setSceneError('أدخل نصًا أو معادلة صالحة أولًا.');return;}
      pushUndoSnapshot();
      setLabels([...labelsRef.current,label]);setSelected(label.id);setSceneError('');
      return;
    }

    if(mode!=='freehand' && shapes.current.length>=MAX_SHAPES){setSceneError('بلغ الرسم الحد الأقصى للأشكال.');return;}
    pushUndoSnapshot();
    setIsDrawing(true);
    setStartPoint(point);
    canvas.setPointerCapture(event.pointerId);
    if(mode==='freehand'){
      const ink=copyBackground();
      ink.strokeStyle=strokeColor;ink.lineWidth=strokeWidth;ink.lineCap='round';ink.lineJoin='round';
      ink.beginPath();ink.moveTo(point.x,point.y);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const point = getCanvasPoint(canvas, event);
    if (mode === 'freehand') {
      const ink=background.current?.getContext('2d');
      ink?.lineTo(point.x,point.y);ink?.stroke();redraw();
      return;
    }

    drawShape(point);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    if(canvas && isDrawing && startPoint && mode!=='freehand' && mode!=='text' && event.type==='pointerup'){
      const {x,y}=getCanvasPoint(canvas,event);
      if(x!==startPoint.x||y!==startPoint.y){
        shapes.current=[...shapes.current,{mode,x1:startPoint.x,y1:startPoint.y,x2:x,y2:y,width:strokeWidth,color:strokeColor}];
        selectShape(shapes.current.length-1);
      }
    }
    redraw();setIsDrawing(false);setStartPoint(null);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context=canvas.getContext('2d');if(!context)return;
    pushUndoSnapshot();background.current=null;shapes.current=[];selectShape(-1);
    setLabels([]);setSelected(null);
    prepareCanvas(canvas, showGrid);
  };

  const snapshot=pushUndoSnapshot;
  const shape=shapes.current[shapeIndex];
  const editShape=(patch:Partial<FigureShape>|null,remember=true)=>{
    if(!shape)return;
    if(remember)snapshot();
    shapes.current=patch?shapes.current.map((s,i)=>i===shapeIndex?{...s,...patch}:s):shapes.current.filter((_,i)=>i!==shapeIndex);
    if(!patch)selectShape(-1);
    redraw();
  };
  const selectLabel=(id:string)=>{
    const label=labelsRef.current.find(l=>l.id===id);if(!label)return;
    setSelected(id);setMode('text');setTextLabel(label.source);setLabelKind(label.kind);setLabelDirection(label.direction);
    setLabelSize(label.size);setNumericStyle(label.numericStyle);setStrokeColor(label.color);
    setTextStyle(label.textStyle??{bold:true,italic:false,underline:false});
  };
  const applyLabel=(source=textLabel,kind=labelKind)=>{
    const label=labelsRef.current.find(l=>l.id===selected);
    if(!label)return;
    const next:FigureLabel={...label,source,kind,size:labelSize,direction:labelDirection,numericStyle,color:strokeColor};
    if(kind==='text')next.textStyle=textStyle;
    else delete next.textStyle;
    if(!validateFigureLabel(next)){setSceneError('النص أو المعادلة غير صالحة.');return;}
    snapshot();setLabels(labelsRef.current.map(l=>l.id===selected?next:l));setSceneError('');
  };
  const handleInsert = async () => {
    const canvas = canvasRef.current;
    if (!canvas||exportBusy) return;
    setExportBusy(true);setSceneError('');
    try{
      const {rasterizeFigure}=await import('../utils/figureAuthoring/figureRaster');
      await onInsertImage(await rasterizeFigure(background.current,layerRef.current,labelsRef.current.length,shapes.current));
    }catch(e){setSceneError(e instanceof Error?e.message:'تعذر تصدير الرسم.');}finally{setExportBusy(false);}
  };
  const saveScene=()=>{
    const canvas=canvasRef.current;if(!canvas)return;
    try{
      const json=serializeFigureScene(background.current?.toDataURL('image/png')??'',labelsRef.current,shapes.current);
      const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));const link=document.createElement('a');
      link.href=url;link.download='almeaa-figure.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setSceneError(e instanceof Error?e.message:'تعذر حفظ مصدر الرسم.');}
  };
  const loadScene=async (file:File)=>{
    if(file.size>4_000_000){setSceneError('ملف الرسم أكبر من الحد المسموح.');return;}
    try{
      const scene=parseFigureScene(await file.text());
      let base:HTMLCanvasElement|null=null;
      if(scene.basePng){
        const image=new Image();image.src=scene.basePng;await image.decode();
        if(image.naturalWidth!==CANVAS_WIDTH||image.naturalHeight!==CANVAS_HEIGHT)throw Error('أبعاد مصدر الرسم غير صحيحة.');
        base=document.createElement('canvas');base.width=CANVAS_WIDTH;base.height=CANVAS_HEIGHT;
        base.getContext('2d')!.drawImage(image,0,0);
      }
      snapshot();background.current=base;shapes.current=scene.shapes??[];
      selectShape(shapes.current.length-1);redraw();setLabels(scene.labels);setSelected(null);setSceneError('');
    }catch(e){setSceneError(e instanceof Error?e.message:'تعذر فتح مصدر الرسم.');}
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
            disabled={exportBusy}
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
            onClick={()=>void handleInsert()}
            disabled={exportBusy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition cursor-pointer"
            data-testid="question-editor-insert-drawing"
          >
            <ImagePlus className="h-4 w-4" />
            {exportBusy?'جارٍ إعداد الصورة…':'إدراج كصورة للسؤال'}
          </button>
        </div>
      </div>

      {shapes.current.length>0 && <fieldset disabled={isDrawing||exportBusy} className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <legend>تعديل الشكل</legend>
        <select aria-label="الشكل المطلوب تعديله" value={shapeIndex} onChange={e=>selectShape(Number(e.target.value))}>
          <option value={-1}>اختر شكلًا</option>
          {shapes.current.map((s,i)=><option key={i} value={i}>{i+1} · {modes.find(m=>m.id===s.mode)?.label}</option>)}
        </select>
        {shape && <>
          {(['x1','y1','x2','y2'] as const).map(key=><label key={key} dir="ltr">{key}
            <input type="number" className="w-16 rounded border p-1" min={0} max={key.startsWith('x')?CANVAS_WIDTH:CANVAS_HEIGHT}
              key={shapeIndex+'-'+key+'-'+shape[key]} defaultValue={shape[key]} onBlur={e=>{
                const input=e.currentTarget;
                if(!input.validity.valid||!Number.isFinite(input.valueAsNumber))input.value=String(shape[key]);
                else if(input.valueAsNumber!==shape[key])editShape({[key]:input.valueAsNumber});
              }}/>
          </label>)}
          <button type="button" aria-pressed={adjusting} onClick={()=>setAdjusting(!adjusting)}>{adjusting?'إنهاء التعديل':'تعديل بالسحب'}</button>
          <button type="button" onClick={()=>editShape({color:strokeColor,width:strokeWidth})}>تطبيق اللون والسُّمك</button>
          <button type="button" onClick={()=>editShape(null)}>حذف الشكل</button>
        </>}
      </fieldset>}
      {mode === 'text' && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-indigo-100 bg-white p-2">
          <label className="text-xs font-bold">نوع النص<select aria-label="نوع النص على الرسم" value={labelKind} onChange={e=>{setLabelKind(e.target.value as 'text'|'math');setTextLabel('');}}><option value="text">نص</option><option value="math">معادلة</option></select></label>
          <label className="text-xs font-bold">اتجاه<select aria-label="اتجاه معادلة الرسم" value={labelDirection} onChange={e=>setLabelDirection(e.target.value as QuestionMathDirection)}><option value="rtl">عربي</option><option value="ltr">English</option></select></label>
          <label className="text-xs font-bold">الأرقام<select aria-label="أرقام الرسم" value={numericStyle} onChange={e=>setNumericStyle(e.target.value as NumericStyle)}><option value="context">حسب السياق</option><option value="arabic-indic">١٢٣</option><option value="western">123</option><option value="preserve">كما كُتبت</option></select></label>
          <label className="text-xs font-bold">الحجم<input type="number" aria-label="حجم نص الرسم" min={12} max={56} value={labelSize} onChange={e=>setLabelSize(Number(e.target.value))} className="w-14"/></label>
          {labelKind==='math'&&<button type="button" onClick={()=>setFormulaOpen(true)} className="rounded-lg border px-2 py-1 font-bold text-indigo-800">محرر معادلة الرسم ∑</button>}
          {labelKind==='text' && <QuestionTextTools label="نص الرسم" disabled={exportBusy} onFormat={format=>{
            if(format==='rtl'||format==='ltr')setLabelDirection(format);
            else setTextStyle(prev=>({...prev,[format]:!prev[format]}));
          }}/>}
          <input dir={labelKind==='text'?labelDirection:'auto'}
            style={labelKind==='text'?{fontWeight:textStyle.bold?700:400,fontStyle:textStyle.italic?'italic':'normal',textDecoration:textStyle.underline?'underline':'none'}:undefined}
            value={textLabel}
            onChange={(event) => setTextLabel(event.target.value)}
            maxLength={512}
            className="h-8 w-28 rounded-lg border border-indigo-300 bg-indigo-50/40 px-2 text-center text-xs font-black text-indigo-900 outline-none focus:ring-2 focus:ring-indigo-400"
            placeholder="س، ص، 90°"
            aria-label="نص الرمز الرياضي"
          />
          {labelKind==='text'&&QUICK_LABELS.map((lbl) => (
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
          {selected&&<><button type="button" onClick={()=>applyLabel()} className="rounded-lg border px-2 py-1 text-xs font-bold">تطبيق على النص المحدد</button><button type="button" onClick={()=>{snapshot();setLabels(labelsRef.current.filter(l=>l.id!==selected));setSelected(null);}} className="rounded-lg border px-2 py-1 text-xs font-bold text-rose-700">حذف النص المحدد</button><button type="button" onClick={()=>setSelected(null)} className="rounded-lg border px-2 py-1 text-xs font-bold">نص جديد</button></>}
        </div>
      )}
      {formulaOpen&&<QuestionFormulaComposer field="الرسم" range={{source:'',start:0,end:0,initialLatex:labelKind==='math'?textLabel:'',delimiters:['$','$']}} mathDirection={labelDirection} presentation={{mathDirection:labelDirection,numericStyle}} error="" onCancel={()=>setFormulaOpen(false)} onConfirm={latex=>{setTextLabel(latex);setLabelKind('math');if(selected)applyLabel(latex,'math');setFormulaOpen(false);}}/>}
      <div className="mb-2 flex flex-wrap gap-2">
        <button type="button" onClick={saveScene} className="rounded-lg border bg-white px-2 py-1 text-xs font-bold">تنزيل مصدر الرسم القابل للتعديل</button>
        <button type="button" onClick={()=>sceneInput.current?.click()} className="rounded-lg border bg-white px-2 py-1 text-xs font-bold">فتح مصدر رسم سابق</button>
        <input ref={sceneInput} type="file" accept=".json,application/json" hidden onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void loadScene(file);}}/>
      </div>
      {sceneError&&<p role="alert" className="mb-2 text-xs font-bold text-rose-700">{sceneError}</p>}
      {pasteNotice && (
        <p role="status" className="mb-2 text-xs font-bold text-emerald-700">
          {pasteNotice}
        </p>
      )}

      <div
        tabIndex={0}
        className="relative overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-inner focus:border-indigo-400 focus:outline-none"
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
        <DrawingLabelLayer labels={labels} selected={selected} layerRef={layerRef} onSelect={selectLabel} onBeginMove={snapshot} onMove={(id,x,y)=>setLabels(labelsRef.current.map(l=>l.id===id?{...l,x,y}:l))}/>
        {adjusting && shape && ([1,2] as const).map(n=><button key={n} type="button" disabled={exportBusy}
          aria-label={n===1?'تحريك بداية الشكل':'تحريك نهاية الشكل'}
          className="absolute z-10 h-5 w-5 touch-none rounded-full border-2 border-indigo-700 bg-white shadow"
          style={{left:shape[n===1?'x1':'x2']/CANVAS_WIDTH*100+'%',top:shape[n===1?'y1':'y2']/CANVAS_HEIGHT*100+'%',transform:'translate(-50%,-50%)'}}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);snapshot();}}
          onPointerMove={e=>{
            const canvas=canvasRef.current;
            if(!canvas||!e.currentTarget.hasPointerCapture(e.pointerId))return;
            const {x,y}=getCanvasPoint(canvas,e);
            editShape(n===1?{x1:x,y1:y}:{x2:x,y2:y},false);
          }}
        />)}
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
