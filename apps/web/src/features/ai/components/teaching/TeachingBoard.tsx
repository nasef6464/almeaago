import React, { useEffect, useRef, useState } from 'react';
import katex from 'katex';
import DOMPurify from 'dompurify';
import 'katex/dist/katex.min.css';
import { Eraser } from 'lucide-react';
import type { BoardElement } from './boardState';
import { WhiteboardWriting } from './WhiteboardWriting';
import { WhiteboardInk } from './WhiteboardInk';

const Formula: React.FC<{ content: string; isLight?: boolean }> = ({ content, isLight = false }) => {
  const html = React.useMemo(() => {
    try {
      return katex.renderToString(content, {
        displayMode: true,
        throwOnError: false,
        trust: false,
        maxExpand: 100,
        maxSize: 10,
      });
    } catch {
      return DOMPurify.sanitize(content, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
    }
  }, [content]);

  return (
    <div
      dir="ltr"
      className={`overflow-x-auto py-2 text-center text-xl sm:text-2xl font-serif ${
        isLight ? 'text-indigo-800' : 'text-emerald-200'
      }`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

/**
 * Zero-token vector diagram hint rendered locally when a step discusses
 * common Qudrat/Tahsili geometric shapes.
 */
const GeometryDiagramHint: React.FC<{ content: string; isLight: boolean }> = ({ content, isLight }) => {
  const stroke = isLight ? '#4f46e5' : '#34d399';
  const fill = isLight ? 'rgba(79,70,229,0.08)' : 'rgba(52,211,153,0.10)';

  if (/مثلث|△/.test(content)) {
    return (
      <svg width="48" height="42" viewBox="0 0 48 42" className="shrink-0 opacity-90" aria-hidden="true">
        <polygon points="24,4 44,38 4,38" fill={fill} stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
      </svg>
    );
  }
  if (/دائرة|نصف القطر|نق|محيط الدائرة/.test(content)) {
    return (
      <svg width="44" height="44" viewBox="0 0 44 44" className="shrink-0 opacity-90" aria-hidden="true">
        <circle cx="22" cy="22" r="17" fill={fill} stroke={stroke} strokeWidth="2.2" />
        <line x1="22" y1="22" x2="39" y2="22" stroke={stroke} strokeWidth="1.8" strokeDasharray="3 2" />
        <circle cx="22" cy="22" r="2.2" fill={stroke} />
      </svg>
    );
  }
  if (/مستطيل|مربع|مساحة|محيط/.test(content)) {
    return (
      <svg width="48" height="36" viewBox="0 0 48 36" className="shrink-0 opacity-90" aria-hidden="true">
        <rect x="4" y="4" width="40" height="28" rx="3" fill={fill} stroke={stroke} strokeWidth="2.2" />
      </svg>
    );
  }
  if (/زاوية|∠|توازي|∥|عمودي/.test(content)) {
    return (
      <svg width="44" height="38" viewBox="0 0 44 38" className="shrink-0 opacity-90" aria-hidden="true">
        <path d="M6 32 L38 32 M6 32 L28 8" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <path d="M18 32 A 12 12 0 0 0 14 23" stroke={stroke} strokeWidth="1.8" fill="none" />
      </svg>
    );
  }
  return null;
};

const ScratchpadOverlay: React.FC<{ isLight: boolean }> = ({ isLight }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasStrokes, setHasStrokes] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = rect.width;
        canvas.height = rect.height;
      }
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setHasStrokes(false);
    }
  };

  return (
    <div className="absolute inset-0 z-20 rounded-2xl" data-testid="board-scratchpad">
      <canvas
        ref={canvasRef}
        className="h-full w-full touch-none cursor-crosshair rounded-2xl"
        onPointerDown={(e) => {
          const ctx = e.currentTarget.getContext('2d');
          if (!ctx) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const { x, y } = getPoint(e);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.strokeStyle = isLight ? '#2563eb' : '#38bdf8';
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          drawing.current = true;
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = e.currentTarget.getContext('2d');
          if (!ctx) return;
          const { x, y } = getPoint(e);
          ctx.lineTo(x, y);
          ctx.stroke();
          if (!hasStrokes) setHasStrokes(true);
        }}
        onPointerUp={() => {
          drawing.current = false;
        }}
        onPointerCancel={() => {
          drawing.current = false;
        }}
      />
      {hasStrokes ? (
        <button
          type="button"
          onClick={clearCanvas}
          className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-xl bg-rose-600/90 px-3 py-1.5 text-xs font-black text-white shadow-md hover:bg-rose-700 transition"
        >
          <Eraser size={13} />
          <span>مسح المسودة</span>
        </button>
      ) : (
        <span className="pointer-events-none absolute left-3 top-3 rounded-lg bg-sky-500/20 px-2.5 py-1 text-[11px] font-bold text-sky-300">
          اكتب مسودتك هنا بإصبعك أو الماوس
        </span>
      )}
    </div>
  );
};

export const TeachingBoard: React.FC<{
  elements: BoardElement[];
  narration: string;
  language?: string;
  boardTheme?: 'dark' | 'light';
  scratchpadOpen?: boolean;
}> = ({
  elements,
  narration,
  language = 'ar-SA',
  boardTheme = 'dark',
  scratchpadOpen = false,
}) => {
  const isArabic = language.startsWith('ar');
  const isLight = boardTheme === 'light';

  return (
    <div
      className={`relative flex min-h-[320px] flex-col justify-between gap-5 p-4 sm:p-7 rounded-2xl select-text transition-colors ${
        isLight
          ? 'bg-white text-slate-900 border border-slate-200'
          : 'bg-slate-950 text-white'
      }`}
      data-testid="teaching-board"
      dir={isArabic ? 'rtl' : 'ltr'}
    >
      {scratchpadOpen ? <ScratchpadOverlay isLight={isLight} /> : null}

      <div className="min-h-56 space-y-4" aria-label="خطوات السبورة">
        {elements.length === 0 ? (
          <div className={`flex h-48 items-center justify-center font-bold text-sm ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>
            السبورة جاهزة للكتابة...
          </div>
        ) : null}

        {elements.map((element, index) => {
          const isActiveStep = index === elements.length - 1;
          const cardTone =
            element.emphasis === 'box'
              ? isLight
                ? 'border-2 border-emerald-500 bg-emerald-50 text-slate-900 shadow-sm'
                : 'border-2 border-emerald-400/90 bg-emerald-500/15 shadow-lg shadow-emerald-950/40'
              : element.emphasis === 'highlight'
              ? isLight
                ? 'border border-amber-400 bg-amber-50 text-amber-950'
                : 'border border-amber-400/40 bg-amber-400/15 text-amber-200'
              : isLight
              ? 'bg-slate-50 border border-slate-200 text-slate-800'
              : 'bg-slate-900/60 border border-slate-800/80 text-slate-100';

          return (
            <div
              key={element.id}
              className={`relative rounded-2xl px-5 py-3.5 transition-all duration-300 ${cardTone} ${
                isActiveStep
                  ? isLight
                    ? 'ring-2 ring-indigo-500/30'
                    : 'ring-1 ring-emerald-400/40'
                  : ''
              }`}
            >
              {isActiveStep ? (
                <span
                  aria-hidden="true"
                  className="absolute -right-1.5 top-4 flex h-3 w-3 items-center justify-center"
                >
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                </span>
              ) : null}

              {element.emphasis ? (
                <WhiteboardInk
                  kind={element.emphasis}
                  progress={element.progress}
                  active={isActiveStep}
                />
              ) : null}

              <WhiteboardWriting
                key={element.content}
                progress={element.progress}
                rtl={element.kind === 'text' && isArabic}
                active={isActiveStep && !element.emphasis}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1" data-testid={element.kind === 'formula' ? 'teaching-formula-line' : undefined}>
                    {element.kind === 'formula' ? (
                      <Formula content={element.content} isLight={isLight} />
                    ) : (
                      <p
                        className={`whitespace-pre-wrap text-base sm:text-lg font-bold leading-8 ${
                          isLight ? 'text-slate-800' : 'text-slate-100'
                        }`}
                      >
                        {element.content}
                      </p>
                    )}
                  </div>
                  <GeometryDiagramHint content={element.content} isLight={isLight} />
                </div>
              </WhiteboardWriting>
            </div>
          );
        })}
      </div>

      {narration ? (
        <div className={`border-t pt-4 mt-2 ${isLight ? 'border-slate-200' : 'border-slate-800/80'}`}>
          <div className="flex items-start gap-2.5">
            <span className="inline-block mt-1.5 h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <p
              className={`text-sm sm:text-base leading-7 font-medium ${
                isLight ? 'text-slate-700' : 'text-slate-300'
              }`}
              aria-live="polite"
              aria-atomic="true"
            >
              {narration}
            </p>
          </div>
        </div>
      ) : null}

      <style>{`
        .teaching-writing {
          clip-path: inset(0 calc(100% - var(--reveal)) 0 0);
          transition: clip-path 0.08s linear;
        }
        .teaching-writing-rtl {
          clip-path: inset(0 0 0 calc(100% - var(--reveal)));
          transition: clip-path 0.08s linear;
        }
        @media (prefers-reduced-motion: reduce) {
          .teaching-writing, .teaching-writing-rtl {
            clip-path: none !important;
          }
        }
      `}</style>
    </div>
  );
};
