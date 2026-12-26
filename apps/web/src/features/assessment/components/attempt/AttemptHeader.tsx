import { Clock3, Moon, Save, Send, Star, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Attempt } from '../../api/attempt-client';
import { formatTimerCountdown } from '../../questionPresentation';

interface AttemptHeaderProps {
  attempt: Attempt;
  index: number;
  isNightMode: boolean;
  onToggleNightMode: () => void;
  secondsLeft: number | null;
  elapsedSeconds: number;
  returnTo: string;
  returnLabel: string;
  markedForReview: boolean;
  savingAnswer: boolean;
  busy: boolean;
  hasPendingDraft: boolean;
  isSaving: boolean;
  onToggleReview: () => void;
  onSaveForLater: () => void;
  onOpenConfirmSubmit: () => void;
}

export function AttemptHeader({
  attempt,
  index,
  isNightMode,
  onToggleNightMode,
  secondsLeft,
  elapsedSeconds,
  returnTo,
  returnLabel,
  markedForReview,
  savingAnswer,
  busy,
  hasPendingDraft,
  isSaving,
  onToggleReview,
  onSaveForLater,
  onOpenConfirmSubmit,
}: AttemptHeaderProps) {
  return (
    <header
      className={`sticky top-3 z-30 rounded-2xl border p-4 shadow-sm backdrop-blur-md transition-colors ${
        isNightMode ? 'border-slate-800 bg-slate-900/90 text-white' : 'border-slate-200 bg-white/90 text-slate-900'
      }`}
    >
      {returnTo ? (
        <Link
          to={returnTo}
          className={`mb-3 inline-block rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
            isNightMode
              ? 'border-slate-700 bg-slate-800 text-white hover:bg-slate-700'
              : 'border-slate-200 bg-slate-100 text-slate-800 hover:bg-slate-200'
          }`}
        >
          {returnLabel}
        </Link>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-amber-500">{attempt.kind === 'mock' ? 'اختبار محاكي جارٍ' : attempt.normalMode === 'practice' ? 'تدريب جارٍ' : 'اختبار جارٍ'}</p>
          <h1 className="text-lg font-black">{attempt.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleNightMode}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-black transition ${
              isNightMode
                ? 'border-slate-700 bg-slate-800 text-amber-300 hover:bg-slate-700'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="تبديل الوضع الليلي / النهاري"
          >
            {isNightMode ? <Sun size={15} /> : <Moon size={15} />}
            <span>{isNightMode ? 'نهاري' : 'ليلي'}</span>
          </button>

          <div
            className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 font-mono text-xs font-black transition-colors ${
              secondsLeft != null && secondsLeft < 180
                ? 'border-rose-400 bg-rose-50 text-rose-700 animate-pulse'
                : isNightMode
                ? 'border-slate-700 bg-slate-800 text-amber-300'
                : 'border-amber-200 bg-amber-50 text-amber-700'
            }`}
          >
            <Clock3 size={15} />
            <span>
              {secondsLeft != null
                ? `متبقي: ${formatTimerCountdown(secondsLeft)}`
                : `المستغرق: ${formatTimerCountdown(elapsedSeconds)}`}
            </span>
          </div>

          {attempt.allowQuestionReview ? (
            <button
              type="button"
              disabled={savingAnswer || busy || hasPendingDraft}
              onClick={onToggleReview}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-black transition disabled:opacity-40 ${
                markedForReview
                  ? 'border-amber-400 bg-amber-400 text-slate-950 shadow-xs'
                  : isNightMode
                  ? 'border-slate-700 bg-slate-800 text-amber-300 hover:bg-slate-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
              }`}
            >
              <Star size={14} className={markedForReview ? 'fill-current' : ''} />
              <span>{markedForReview ? 'معلّم للمراجعة' : 'مراجعة لاحقاً'}</span>
            </button>
          ) : null}

          {attempt.status === 'in_progress' ? (
            <button
              type="button"
              onClick={onSaveForLater}
              disabled={savingAnswer || busy || hasPendingDraft}
              aria-describedby={attempt.expiresAt || attempt.sectionProgress?.deadline ? 'attempt-save-timing' : undefined}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"
            >
              <Save size={14} aria-hidden="true" />
              حفظ والاستكمال لاحقًا
            </button>
          ) : null}

          <button
            type="button"
            onClick={onOpenConfirmSubmit}
            disabled={isSaving}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-white hover:bg-amber-600 shadow-xs disabled:opacity-50"
          >
            <Send size={14} />
            <span>إنهاء الاختبار</span>
          </button>
        </div>
      </div>
      {attempt.expiresAt || attempt.sectionProgress?.deadline ? (
        <p id="attempt-save-timing" className="mt-2 text-xs font-bold text-amber-700 dark:text-amber-300">
          وقت الاختبار يستمر بعد الحفظ والخروج.
        </p>
      ) : null}

      {attempt.showProgressBar ? (
        <div className={`mt-3 h-2 overflow-hidden rounded-full ${isNightMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
          <div
            className="h-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${((index + 1) / attempt.questions.length) * 100}%` }}
          />
        </div>
      ) : null}
    </header>
  );
}
