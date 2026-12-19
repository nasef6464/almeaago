import React from 'react';
import { Mic, MicOff, Send, X } from 'lucide-react';
import type { SmartTeacherTurn } from './instantStoryboardBuilder';

interface SmartTeacherDialogueSidebarProps {
  turns: SmartTeacherTurn[];
  message: string;
  pending: boolean;
  listening: boolean;
  onMessageChange: (value: string) => void;
  onClose: () => void;
  onFocusInput: () => void;
  onToggleListening: () => void;
  onQuickAction: (kind: 'wrong_choice' | 'fast_way' | 'simplify') => void;
  onSubmit: (message: string) => void;
}

export function SmartTeacherDialogueSidebar({
  turns,
  message,
  pending,
  listening,
  onMessageChange,
  onClose,
  onFocusInput,
  onToggleListening,
  onQuickAction,
  onSubmit,
}: SmartTeacherDialogueSidebarProps) {
  return (
    <aside
      id="teacher-dialogue"
      className="flex min-h-0 flex-col border-t border-white/10 bg-slate-900/80 p-3 lg:border-r lg:border-t-0"
    >
      <div className="flex items-center justify-between pb-2 border-b border-white/10">
        <h3 className="font-black text-xs text-slate-200">حوار المعلم الذكي</h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white"
          aria-label="إغلاق الحوار"
        >
          <X size={16} />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-auto py-3">
        {turns.length === 0 ? (
          <div className="space-y-2 py-2">
            <p className="text-center text-xs text-slate-400">
              اختر سؤالاً سريعاً أو اكتب استفسارك:
            </p>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                disabled={pending || listening}
                onClick={() => onQuickAction('wrong_choice')}
                className="rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-right text-xs font-bold text-slate-200 hover:border-emerald-500/50 hover:bg-slate-800 transition"
              >
                💡 ليش هذا هو الاختيار الصحيح؟
              </button>
              <button
                type="button"
                disabled={pending || listening}
                onClick={() => onQuickAction('fast_way')}
                className="rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-right text-xs font-bold text-slate-200 hover:border-emerald-500/50 hover:bg-slate-800 transition"
              >
                ⚡ أبي طريقة الحل السريع (قدرات)
              </button>
              <button
                type="button"
                disabled={pending || listening}
                onClick={() => onQuickAction('simplify')}
                className="rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-right text-xs font-bold text-slate-200 hover:border-emerald-500/50 hover:bg-slate-800 transition"
              >
                🧩 بسّط لي هذه الخطوة أكثر
              </button>
            </div>
          </div>
        ) : null}
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`rounded-2xl p-3 text-xs leading-6 ${
              turn.role === 'student'
                ? 'bg-violet-600/30 border border-violet-500/40 text-violet-100 mr-4'
                : 'bg-slate-800 border border-slate-700 text-slate-200 ml-4'
            }`}
          >
            <div className="text-[10px] font-black opacity-60 mb-1">
              {turn.role === 'student' ? 'سؤالك:' : 'المعلم:'}
            </div>
            {turn.text}
          </div>
        ))}
      </div>

      <form
        className="mt-2 flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(message);
        }}
      >
        <input
          aria-label="سؤالك للمعلم"
          value={message}
          onChange={(event) => onMessageChange(event.target.value)}
          onFocus={onFocusInput}
          disabled={pending || listening}
          maxLength={800}
          placeholder="اسأل المعلم عن هذه الخطوة..."
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-violet-500 focus:outline-hidden"
        />

        <button
          type="button"
          onClick={onToggleListening}
          disabled={pending}
          className={`min-h-9 min-w-9 rounded-xl p-2 transition ${
            listening ? 'bg-rose-600 text-white animate-pulse' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
          aria-label={listening ? 'إيقاف الاستماع' : 'تحدث مع المعلم'}
          title="تحدث بالصوت"
        >
          {listening ? <MicOff size={16} /> : <Mic size={16} />}
        </button>

        <button
          type="submit"
          disabled={pending || listening || !message.trim()}
          className="min-h-9 min-w-9 rounded-xl bg-violet-600 p-2 text-white hover:bg-violet-700 disabled:opacity-40 transition"
          aria-label="إرسال السؤال للمعلم"
        >
          <Send size={16} />
        </button>
      </form>
    </aside>
  );
}
