import React from 'react';
import { ChevronLeft, ChevronRight, Hand, Pause, Play, RotateCcw } from 'lucide-react';

interface SmartTeacherControlsBarProps {
  hasPlan: boolean;
  sceneCount: number;
  sceneIndex: number;
  playing: boolean;
  hasCheckpoint: boolean;
  pending: boolean;
  listening: boolean;
  chatOpen: boolean;
  onSeek: (index: number) => void;
  onTogglePlay: () => void;
  onToggleChat: () => void;
  onQuickAction: (kind: 'wrong_choice' | 'fast_way' | 'simplify') => void;
}

export function SmartTeacherControlsBar({
  hasPlan,
  sceneCount,
  sceneIndex,
  playing,
  hasCheckpoint,
  pending,
  listening,
  chatOpen,
  onSeek,
  onTogglePlay,
  onToggleChat,
  onQuickAction,
}: SmartTeacherControlsBarProps) {
  return (
    <>
      {hasPlan ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="min-h-9 min-w-9 rounded-xl bg-slate-800 p-2 text-slate-300 hover:text-white disabled:opacity-40 transition"
              disabled={pending || listening || sceneIndex === 0}
              onClick={() => onSeek(sceneIndex - 1)}
              aria-label="الخطوة السابقة"
              title="السابق"
            >
              <ChevronRight size={18} />
            </button>

            <button
              type="button"
              className="flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-40 transition"
              disabled={pending || listening || hasCheckpoint}
              onClick={onTogglePlay}
            >
              {playing ? <Pause size={15} /> : <Play size={15} />}
              <span>{playing ? 'إيقاف مؤقت' : 'تشغيل'}</span>
            </button>

            <button
              type="button"
              className="min-h-9 min-w-9 rounded-xl bg-slate-800 p-2 text-slate-300 hover:text-white disabled:opacity-40 transition"
              disabled={pending || listening || sceneIndex >= sceneCount - 1}
              onClick={() => onSeek(sceneIndex + 1)}
              aria-label="الخطوة التالية"
              title="التالي"
            >
              <ChevronLeft size={18} />
            </button>

            <span className="text-xs font-black text-slate-400 mr-2">
              المشهد {sceneIndex + 1} من {sceneCount}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="min-h-9 rounded-xl bg-slate-800 px-3 text-xs font-bold text-slate-300 hover:text-white transition flex items-center gap-1"
              onClick={() => onSeek(0)}
              aria-label="إعادة الشرح من البداية"
            >
              <RotateCcw size={14} />
              <span className="hidden sm:inline">من البداية</span>
            </button>

            <button
              type="button"
              className={`inline-flex items-center gap-1.5 min-h-9 rounded-xl px-3.5 text-xs font-black transition ${
                chatOpen
                  ? 'bg-violet-600 text-white'
                  : 'bg-violet-600/20 text-violet-200 border border-violet-500/40 hover:bg-violet-600 hover:text-white'
              }`}
              onClick={onToggleChat}
              aria-expanded={chatOpen}
            >
              <Hand size={15} />
              <span>{chatOpen ? 'إخفاء الحوار' : 'اسأل المعلم'}</span>
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['أبسط أكثر', 'simplify'],
            ['لماذا هذه الخطوة؟', 'wrong_choice'],
            ['مثال آخر', 'fast_way'],
            ['أعد الشرح', 'restart'],
          ] as const
        ).map(([label, kind]) => (
          <button
            key={label}
            type="button"
            disabled={pending || listening}
            className="min-h-8 rounded-full border border-slate-800 bg-slate-900/70 px-3 text-[11px] font-bold text-slate-300 hover:border-emerald-500/50 hover:text-white disabled:opacity-40 transition"
            onClick={() => {
              if (kind === 'restart') {
                onSeek(0);
                return;
              }
              onQuickAction(kind);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
