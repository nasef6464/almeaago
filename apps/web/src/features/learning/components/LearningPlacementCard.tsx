import { CheckCircle2, ChevronRight, FileCheck, Loader2, Lock, Play } from 'lucide-react';
import { BankBadges } from '../../questionbank/components/BankFilters';
import type { LearnerAssessmentPlacement } from '../../assessment/api/assessment-types';

interface LearningPlacementCardProps {
  row: LearnerAssessmentPlacement;
  mode: 'training' | 'exam';
  legacySubjectScreen?: boolean;
  startingPlacementId: string;
  onStart: (row: LearnerAssessmentPlacement) => void;
}

export function LearningPlacementCard({
  row,
  mode,
  legacySubjectScreen = false,
  startingPlacementId,
  onStart,
}: LearningPlacementCardProps) {
  const hasAttempted = row.attemptCount > 0;
  const isCompleted = row.maxAttempts > 0 && row.attemptCount >= row.maxAttempts;
  const isFree = row.accessType === 'free';
  const isOpen = row.accessAllowed;
  const isStarting = startingPlacementId === row.placementId;
  const isExam = mode === 'exam';

  return (
    <article
      className={
        !isExam && legacySubjectScreen
          ? 'group flex flex-col rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-3.5 shadow-xs transition hover:border-indigo-400 hover:shadow-md text-right gap-3 sm:flex-row sm:items-center sm:justify-between'
          : 'group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-3.5 shadow-xs transition hover:border-indigo-400 hover:shadow-md text-right min-h-[96px] sm:min-h-[104px]'
      }
    >
      <div
        className={
          !isExam && legacySubjectScreen
            ? 'flex min-w-0 flex-1 items-start gap-3'
            : 'flex items-start gap-3 w-full'
        }
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 shadow-xs ${
            !row.accessAllowed
              ? 'bg-amber-50 text-amber-600'
              : hasAttempted
              ? 'bg-emerald-50 text-emerald-600'
              : 'bg-indigo-50 text-indigo-600'
          }`}
        >
          {!row.accessAllowed ? (
            <Lock size={18} />
          ) : hasAttempted ? (
            <CheckCircle2 size={18} />
          ) : isExam ? (
            <FileCheck size={18} />
          ) : (
            <Play size={18} className="fill-current" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h3 className="min-w-0 text-sm sm:text-base font-bold break-words">
              <span className="inline-block max-w-full whitespace-normal break-words px-3 py-0.5 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/60 text-indigo-950 dark:text-indigo-100 font-extrabold group-hover:bg-indigo-100/90 group-hover:border-indigo-300 group-hover:text-indigo-900 transition-all shadow-2xs">
                {row.title}<BankBadges banks={row.banks} />
              </span>
            </h3>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                isFree
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                  : isOpen
                  ? 'bg-blue-50 text-blue-700 border border-blue-200/60'
                  : 'bg-amber-50 text-amber-700 border border-amber-200/60'
              }`}
            >
              {isFree ? 'مجاني' : isOpen ? 'مفتوح الآن' : 'ضمن باقة'}
            </span>
            {isCompleted ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                <CheckCircle2 size={11} /> مكتمل ({row.attemptCount}/{row.maxAttempts})
              </span>
            ) : hasAttempted ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[10px] font-black text-emerald-700">
                <CheckCircle2 size={11} /> أنجز ({row.attemptCount} {row.attemptCount === 1 ? 'محاولة' : 'محاولات'})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 border border-slate-200/60 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                لم يبدأ
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
            <span
              className={
                isExam
                  ? 'rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700 font-bold border border-emerald-100'
                  : 'rounded-md bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600 font-bold border border-slate-100'
              }
            >
              {isExam ? 'اختبار مادة' : 'بنك تدريب'}
            </span>
            <span>•</span>
            <span className="text-[11px]">المحاولات: {row.attemptCount} من {row.maxAttempts}</span>
          </div>
        </div>
      </div>

      <div
        className={
          !isExam && legacySubjectScreen
            ? 'flex items-center justify-end gap-2 sm:shrink-0'
            : 'mt-3 pt-2.5 border-t border-slate-100/80 flex items-center justify-between gap-2'
        }
      >
        {(isExam || !legacySubjectScreen) && (
          <span className="text-[11px] font-bold text-slate-400">v{row.assessmentVersion}</span>
        )}
        <button
          type="button"
          disabled={(!row.accessAllowed && row.accessReason !== 'package_required' && row.accessReason !== 'paid_required') || (row.accessAllowed && !row.canStart) || isStarting}
          onClick={() => onStart(row)}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 shrink-0 shadow-xs cursor-pointer ${
            isStarting
              ? 'bg-indigo-100 text-indigo-700 cursor-wait'
              : !row.accessAllowed
              ? 'bg-amber-50 text-amber-800 border border-amber-200/80 hover:bg-amber-100'
              : !row.canStart
              ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
              : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-2xs'
          }`}
        >
          {isStarting ? (
            <Loader2 size={14} className="animate-spin" />
          ) : !row.accessAllowed ? (
            <Lock size={14} />
          ) : (
            <Play size={14} className="fill-current" />
          )}
          <span>
            {isStarting
              ? 'جاري البدء...'
              : !row.accessAllowed
              ? (row.accessReason === 'package_required' || row.accessReason === 'paid_required' ? 'فتح الباقة' : 'غير متاح')
              : !row.canStart
              ? 'استُنفدت المحاولات'
              : hasAttempted
              ? (isExam ? 'متابعة الاختبار' : 'متابعة التدريب')
              : (isExam ? 'ابدأ الاختبار' : 'ابدأ التدريب')}
          </span>
          <ChevronRight size={14} className="rotate-180" />
        </button>
      </div>
    </article>
  );
}
