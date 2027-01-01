import { drawBackground, drawElement } from './whiteboardDrawing';
import React, { useRef, useState, useEffect, useCallback } from 'react';
import type { WhiteboardTool, WhiteboardTheme, WhiteboardElement, WhiteboardPoint } from '../../api/classroom-types';
import { WhiteboardToolbar } from './WhiteboardToolbar';
import { MathFormulaModal } from './MathFormulaModal';
import 'katex/dist/katex.min.css';
import { renderWhiteboardFormula } from './whiteboardFormula';
import { normalizePoint, overlayPosition } from './whiteboardCoords';
import { xapi } from '../../api/classroom-xapi';

interface SmartWhiteboardCanvasProps {
  sessionId?: string;
  isReadOnly?: boolean;
  onSyncState?: (elements: WhiteboardElement[], theme: WhiteboardTheme) => void;
  initialElements?: WhiteboardElement[];
  initialTheme?: WhiteboardTheme;
}

export const SmartWhiteboardCanvas: React.FC<SmartWhiteboardCanvasProps> = ({
  sessionId = 'demo',
  isReadOnly = false,
  onSyncState,
  initialElements = [],
  initialTheme = 'math_grid',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [elements, setElements] = useState<WhiteboardElement[]>(initialElements);
  const [history, setHistory] = useState<WhiteboardElement[][]>([initialElements]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const [currentTool, setCurrentTool] = useState<WhiteboardTool>('pen');
  const [currentColor, setCurrentColor] = useState('#1e293b');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [theme, setTheme] = useState<WhiteboardTheme>(initialTheme);
  const [isBroadcast, setIsBroadcast] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [isDrawing, setIsDrawing] = useState(false);
  const [currentElement, setCurrentElement] = useState<WhiteboardElement | null>(null);

  const [formulaModalOpen, setFormulaModalOpen] = useState(false);
  const [pendingTextPos, setPendingTextPos] = useState<WhiteboardPoint | null>(null);
  const [pendingTextValue, setPendingTextValue] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const lastExternalSigRef = useRef<string>('');

  // Sync external initialElements / initialTheme updates (including after first stroke)
  useEffect(() => {
    const incomingSig = JSON.stringify({ elements: initialElements, theme: initialTheme });
    if (incomingSig === lastExternalSigRef.current) return;
    lastExternalSigRef.current = incomingSig;
    setElements(initialElements);
    setTheme(initialTheme);
    setHistory([initialElements]);
    setHistoryIndex(0);
  }, [initialElements, initialTheme]);

  // Synchronize state outwards
  const notifyChange = useCallback(
    (newElements: WhiteboardElement[], currentTheme: WhiteboardTheme) => {
      lastExternalSigRef.current = JSON.stringify({ elements: newElements, theme: currentTheme });
      if (onSyncState && isBroadcast) {
        onSyncState(newElements, currentTheme);
      }
      try {
        sessionStorage.setItem(
          `almeaa:whiteboard:${sessionId}`,
          JSON.stringify({ elements: newElements, theme: currentTheme })
        );
      } catch {}
    },
    [onSyncState, isBroadcast, sessionId]
  );

  // Resize canvas to fill drawing stage
  useEffect(() => {
    const handleResize = () => {
      const canvas = canvasRef.current;
      const stage = stageRef.current || containerRef.current;
      if (!canvas || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(dpr, dpr);
        redrawAll();
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [theme, elements, currentElement]);

  // Redraw all canvas items
  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = parseFloat(canvas.style.width || String(canvas.width));
    const height = parseFloat(canvas.style.height || String(canvas.height));

    ctx.clearRect(0, 0, width, height);

    // Draw Background
    drawBackground(ctx, width, height, theme);

    // Draw saved elements
    elements.forEach((el) => drawElement(ctx, el, width, height));

    // Draw currently drawing element
    if (currentElement) {
      drawElement(ctx, currentElement, width, height);
    }
  }, [elements, currentElement, theme]);

  useEffect(() => {
    redrawAll();
  }, [redrawAll]);

  // Mouse / Touch Handlers. Coordinates are normalized to the board
  // (0..1) so the same stroke renders proportionally on every device.
  const getCanvasCoordinates = (e: React.MouseEvent | React.TouchEvent): WhiteboardPoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if ('touches' in e && e.touches.length > 0) {
      return normalizePoint(e.touches[0].clientX - rect.left, e.touches[0].clientY - rect.top, rect.width, rect.height);
    }
    const mouseEvent = e as React.MouseEvent;
    return normalizePoint(mouseEvent.clientX - rect.left, mouseEvent.clientY - rect.top, rect.width, rect.height);
  };

  const handlePointerDown = (e: React.MouseEvent | React.TouchEvent) => {
    if (isReadOnly) return;
    const pt = getCanvasCoordinates(e);

    if (currentTool === 'text') {
      setPendingTextPos(pt);
      setPendingTextValue('');
      setIsDrawing(false);
      return;
    }

    setIsDrawing(true);

    if (currentTool === 'pen' || currentTool === 'highlighter' || currentTool === 'eraser') {
      setCurrentElement({
        id: `el-${Date.now()}`,
        tool: currentTool,
        color: currentColor,
        strokeWidth,
        points: [pt],
      });
    } else {
      setCurrentElement({
        id: `el-${Date.now()}`,
        tool: currentTool,
        color: currentColor,
        strokeWidth,
        startX: pt.x,
        startY: pt.y,
        endX: pt.x,
        endY: pt.y,
      });
    }
  };

  const handlePointerMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing || !currentElement) return;
    const pt = getCanvasCoordinates(e);

    if (
      currentElement.tool === 'pen' ||
      currentElement.tool === 'highlighter' ||
      currentElement.tool === 'eraser'
    ) {
      setCurrentElement((prev) =>
        prev
          ? {
              ...prev,
              points: [...(prev.points || []), pt],
            }
          : null
      );
    } else {
      setCurrentElement((prev) =>
        prev
          ? {
              ...prev,
              endX: pt.x,
              endY: pt.y,
            }
          : null
      );
    }
  };

  const handlePointerUp = () => {
    if (!isDrawing || !currentElement) return;
    setIsDrawing(false);

    const nextElements = [...elements, currentElement];
    setCurrentElement(null);
    updateHistory(nextElements);

    // Record xAPI interaction
    xapi.recordWhiteboardInteraction(sessionId, 'المعلم', `رسم أداة ${currentElement.tool}`);
  };

  const updateHistory = (newElements: WhiteboardElement[]) => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(newElements);
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    setElements(newElements);
    notifyChange(newElements, theme);
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const nextIdx = historyIndex - 1;
      setHistoryIndex(nextIdx);
      setElements(history[nextIdx]);
      notifyChange(history[nextIdx], theme);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const nextIdx = historyIndex + 1;
      setHistoryIndex(nextIdx);
      setElements(history[nextIdx]);
      notifyChange(history[nextIdx], theme);
    }
  };

  const handleClear = () => {
    setConfirmClearOpen(true);
  };

  const confirmClear = () => {
    updateHistory([]);
    setConfirmClearOpen(false);
  };

  const handleCommitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTextPos || !pendingTextValue.trim()) {
      setPendingTextPos(null);
      setPendingTextValue('');
      return;
    }
    const textElement: WhiteboardElement = {
      id: `el-${Date.now()}`,
      tool: 'text',
      color: currentColor,
      strokeWidth,
      startX: pendingTextPos.x,
      startY: pendingTextPos.y,
      text: pendingTextValue.trim(),
    };
    updateHistory([...elements, textElement]);
    setPendingTextPos(null);
    setPendingTextValue('');
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `whiteboard-${sessionId}-${Date.now()}.png`;
    a.click();
  };

  const handleInsertFormula = (latex: string) => {
    const formulaElement: WhiteboardElement = {
      id: `formula-${Date.now()}`,
      tool: 'formula',
      color: currentColor,
      strokeWidth,
      startX: 0.04 + (elements.filter((el) => el.tool === 'formula').length % 4) * 0.03,
      startY: 0.06 + (elements.filter((el) => el.tool === 'formula').length % 4) * 0.04,
      formula: latex,
    };
    updateHistory([...elements, formulaElement]);
  };

  const handleToggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const formulaElements = elements.filter((el) =>
    Boolean(el && typeof el === 'object' && el.tool === 'formula' && el.formula)
  );

  return (
    <div
      ref={containerRef}
      className={`relative flex h-full min-h-[560px] w-full flex-col overflow-hidden rounded-3xl border border-slate-200 shadow-xl transition-colors dark:border-slate-800 ${
        theme === 'dark_chalkboard' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
      }`}
    >
      {/* Top Toolbar (in flow so it never covers canvas strokes on 390px mobile) */}
      {!isReadOnly && (
        <div className="shrink-0 border-b border-slate-200/80 p-3 z-30 dark:border-slate-800">
          <WhiteboardToolbar
            currentTool={currentTool}
            onSelectTool={setCurrentTool}
            currentColor={currentColor}
            onSelectColor={setCurrentColor}
            strokeWidth={strokeWidth}
            onSelectStrokeWidth={setStrokeWidth}
            theme={theme}
            onSelectTheme={(t) => {
              setTheme(t);
              notifyChange(elements, t);
            }}
            canUndo={historyIndex > 0}
            canRedo={historyIndex < history.length - 1}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onClear={handleClear}
            onExport={handleExportPng}
            onOpenFormulaModal={() => setFormulaModalOpen(true)}
            isBroadcastActive={isBroadcast}
            onToggleBroadcast={() => setIsBroadcast((prev) => !prev)}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
          />
        </div>
      )}

      {/* Non-blocking Clear Confirmation Banner */}
      {confirmClearOpen && !isReadOnly && (
        <div dir="rtl" className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs font-black text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
          <span>هل أنت متأكد من مسح جميع عناصر السبورة الذكية؟</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={confirmClear}
              className="rounded-lg bg-rose-600 px-3 py-1 text-white hover:bg-rose-700"
            >
              نعم، مسح السبورة
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-rose-800 hover:bg-rose-100"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Drawing Stage */}
      <div ref={stageRef} className="relative flex-1 min-h-[420px] w-full">
        <canvas
          ref={canvasRef}
          onMouseDown={handlePointerDown}
          onMouseMove={handlePointerMove}
          onMouseUp={handlePointerUp}
          onMouseLeave={handlePointerUp}
          onTouchStart={handlePointerDown}
          onTouchMove={handlePointerMove}
          onTouchEnd={handlePointerUp}
          className={`h-full w-full touch-none select-none ${isReadOnly ? 'cursor-default' : 'cursor-crosshair'}`}
        />

        {/* Non-blocking Text Input Popover */}
        {pendingTextPos && !isReadOnly && (
          <form
            onSubmit={handleCommitText}
            dir="rtl"
            className="absolute inset-x-4 top-4 z-30 mx-auto flex max-w-md flex-wrap items-center gap-2 rounded-2xl border border-indigo-200 bg-white p-3 shadow-xl dark:border-indigo-800 dark:bg-slate-900"
          >
            <input
              type="text"
              autoFocus
              aria-label="إدخال نص على السبورة"
              value={pendingTextValue}
              onChange={(e) => setPendingTextValue(e.target.value)}
              placeholder="اكتب الملاحظة النصية…"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-black text-white hover:bg-indigo-700"
            >
              إضافة
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingTextPos(null);
                setPendingTextValue('');
              }}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
            >
              إلغاء
            </button>
          </form>
        )}

        {/* Embedded KaTeX Mathematical Formulas Overlay (synced via elements[]) */}
        {formulaElements.map((item) => {
          const latex = typeof item.formula === 'string' ? item.formula : '', html = renderWhiteboardFormula(latex);

          return (
            <div
              key={item.id}
              style={overlayPosition(item)}
              className="absolute z-20 flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-2xl border border-indigo-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-md dark:border-indigo-900 dark:bg-slate-900/95"
            >
              {html !== null ? <div dir="ltr" className="overflow-x-auto text-xl text-slate-900 dark:text-slate-100" dangerouslySetInnerHTML={{ __html: html }} /> : <div dir="auto" className="max-w-[32rem] whitespace-pre-wrap break-words text-base font-bold text-slate-800 dark:text-slate-100">{latex || 'معادلة غير متاحة'}</div>}
              {!isReadOnly && (
                <button
                  type="button"
                  aria-label="حذف المعادلة"
                  onClick={() => updateHistory(elements.filter((f) => f.id !== item.id))}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                >
                  ✕
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* KaTeX Insert Modal */}
      <MathFormulaModal
        isOpen={formulaModalOpen}
        onClose={() => setFormulaModalOpen(false)}
        onInsert={handleInsertFormula}
      />
    </div>
  );
};
