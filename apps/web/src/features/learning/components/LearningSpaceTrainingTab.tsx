import type { ReactNode } from 'react';
import { BookOpen, ChevronRight, Loader2, Lock, Sparkles, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { LearnerAssessmentPlacement } from '../../assessment/api/assessment-types';
import type { LearnerTopicSummary } from '../../content/api/content-types';
import { LearningPlacementCard } from './LearningPlacementCard';

interface LearningSpaceTrainingTabProps {
  legacySubjectScreen: boolean;
  subjectName?: string;
  placementScope: string;
  loadedPlacementScope: string;
  subjectProgress: { scope: string; total: number; completed: number; error?: string } | null;
  onRetryProgress: () => void;
  bankBar: ReactNode;
  bankPracticeURL: string;
  startError: string;
  placementsError: string;
  placementsLoading: boolean;
  placementsHasMore: boolean;
  onRetryPlacements: () => void;
  trainingPlacements: LearnerAssessmentPlacement[];
  trainingFilter: 'all' | 'free' | 'locked';
  onTrainingFilterChange: (filter: 'all' | 'free' | 'locked') => void;
  startingPlacementId: string;
  onStartPlacement: (row: LearnerAssessmentPlacement) => void;
  assessmentHref: string;
  mainTopics: LearnerTopicSummary[];
  onSelectTopicQuizzes: (topicId: string) => void;
  foundationMore: ReactNode;
}

export function LearningSpaceTrainingTab({
  legacySubjectScreen,
  subjectName,
  placementScope,
  loadedPlacementScope,
  subjectProgress,
  onRetryProgress,
  bankBar,
  bankPracticeURL,
  startError,
  placementsError,
  placementsLoading,
  placementsHasMore,
  onRetryPlacements,
  trainingPlacements,
  trainingFilter,
  onTrainingFilterChange,
  startingPlacementId,
  onStartPlacement,
  assessmentHref,
  mainTopics,
  onSelectTopicQuizzes,
  foundationMore,
}: LearningSpaceTrainingTabProps) {
  return (
    <div className="col-span-full space-y-6">
      {subjectProgress?.scope === placementScope && subjectProgress.error && (
        <div role="alert" className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-xs font-bold text-rose-700">
          {subjectProgress.error}{' '}
          <button type="button" onClick={onRetryProgress} className="underline">
            إعادة المحاولة
          </button>
        </div>
      )}
      {subjectProgress?.scope === placementScope && !subjectProgress.error && subjectProgress.total > 0 && (
        <section aria-label="تقدم تدريبات المادة" className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-xs font-bold text-slate-700">
          <div className="flex justify-between gap-3">
            <span>أكملت {subjectProgress.completed} من {subjectProgress.total} تدريبات منشورة</span>
            <span>{Math.round((subjectProgress.completed * 100) / subjectProgress.total)}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="نسبة إكمال تدريبات المادة"
            aria-valuemin={0}
            aria-valuemax={subjectProgress.total}
            aria-valuenow={subjectProgress.completed}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-sky-100"
          >
            <div
              className="h-full rounded-full bg-sky-500"
              style={{ width: `${(subjectProgress.completed * 100) / subjectProgress.total}%` }}
            />
          </div>
          <p className="mt-1 text-[10px] text-slate-500">يشمل العدد التدريبات المنشورة المجانية والمشمولة بالباقات.</p>
        </section>
      )}
      {!legacySubjectScreen && (
        <article className="flex flex-col gap-4 rounded-3xl border border-indigo-100 bg-gradient-to-r from-indigo-900 to-[#2e2b70] p-6 text-white shadow-md sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-black text-indigo-200">
              <Sparkles size={14} className="text-amber-300" />
              بنك الأسئلة والتدريب الذكي
            </div>
            <h2 className="text-2xl font-black">
              {subjectName ? `تدريب وبنك أسئلة ${subjectName}` : 'التدريب وبنك الأسئلة'}
            </h2>
            <p className="max-w-xl text-sm font-medium text-indigo-200 leading-6">
              تدرب على بنوك الأسئلة المصنفة حسب المهارات مع حلول مفصلة وتصحيح فوري وتدرج تلقائي.
            </p>
          </div>
        </article>
      )}

      {bankBar}
      {bankPracticeURL && (
        <Link className="inline-flex rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white" to={bankPracticeURL}>
          تدرّب من البنك المحدد
        </Link>
      )}
      {startError && loadedPlacementScope === placementScope ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700">
          {startError}
        </div>
      ) : null}

      {placementsError && loadedPlacementScope === placementScope ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
          <p>{placementsError}</p>
          <button type="button" onClick={onRetryPlacements} className="mt-3 rounded-xl bg-rose-700 px-4 py-2 text-white">
            إعادة المحاولة
          </button>
        </div>
      ) : placementsLoading || loadedPlacementScope !== placementScope ? (
        <div className="rounded-3xl border border-gray-100 bg-white p-12 text-center shadow-xs">
          <Loader2 size={30} className="mx-auto animate-spin text-indigo-600 mb-3" />
          <p className="text-xs font-bold text-gray-500">جاري تحميل تدريبات وبنوك الأسئلة...</p>
        </div>
      ) : trainingPlacements.length > 0 ? (
        <div className={legacySubjectScreen ? 'mx-auto max-w-4xl space-y-3' : 'space-y-3'}>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-1">
            <div className="text-xs font-black text-slate-700">
              قائمة تدريبات المادة ({trainingPlacements.length})
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => onTrainingFilterChange('all')}
                className={`px-3 py-1 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  trainingFilter === 'all'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                الكل ({trainingPlacements.length})
              </button>
              <button
                type="button"
                onClick={() => onTrainingFilterChange('free')}
                className={`px-3 py-1 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  trainingFilter === 'free'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                }`}
              >
                المجاني ({trainingPlacements.filter((r) => r.accessType === 'free').length})
              </button>
              <button
                type="button"
                onClick={() => onTrainingFilterChange('locked')}
                className={`px-3 py-1 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  trainingFilter === 'locked'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                }`}
              >
                ضمن باقة ({trainingPlacements.filter((r) => !r.accessAllowed).length})
              </button>
            </div>
          </div>

          <div className={legacySubjectScreen ? 'space-y-3' : 'grid gap-3.5 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3'}>
            {trainingPlacements
              .filter((row) => {
                if (trainingFilter === 'free') return row.accessType === 'free';
                if (trainingFilter === 'locked') return !row.accessAllowed;
                return true;
              })
              .map((row) => (
                <LearningPlacementCard
                  key={row.placementId}
                  row={row}
                  mode="training"
                  legacySubjectScreen={legacySubjectScreen}
                  startingPlacementId={startingPlacementId}
                  onStart={onStartPlacement}
                />
              ))}
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-gray-200 bg-white p-8 text-center shadow-xs mb-6">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <BookOpen size={24} />
          </div>
          <h3 className="text-base font-black text-gray-900">بنوك التدريب الشاملة</h3>
          <p className="mx-auto mt-1 max-w-md text-xs font-bold leading-5 text-gray-500">
            اختر أي مهارة من الأسفل للبدء في حل تدريباتها المباشرة.
          </p>
        </div>
      )}

      {placementsHasMore && !placementsLoading && !placementsError && loadedPlacementScope === placementScope ? (
        <Link to={assessmentHref} className="inline-flex rounded-xl border border-indigo-200 bg-white px-4 py-2 font-bold text-indigo-700">
          عرض المزيد
        </Link>
      ) : null}

      {mainTopics.length > 0 ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div>
              <h3 className="text-lg font-black text-slate-900">تدريب المهارات التأسيسية ({mainTopics.length} مهارة)</h3>
              <p className="text-xs font-bold text-slate-500">تدرب على مهارات المادة بشكل تفاعلي وتراكمي</p>
            </div>
          </div>
          <div className="grid gap-3.5 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {mainTopics.map((topic) => {
              const isFree = topic.isFree === true;
              return (
                <article
                  key={topic.id}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-3.5 shadow-xs transition hover:border-indigo-400 hover:shadow-md text-right min-h-[96px] sm:min-h-[104px]"
                >
                  <div className="flex items-start gap-3 w-full">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                        topic.isLocked
                          ? 'bg-amber-50 text-amber-600'
                          : isFree
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-indigo-50 text-indigo-600'
                      }`}
                    >
                      {topic.isLocked ? <Lock size={18} /> : <Target size={18} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <h4 className="min-w-0 text-sm sm:text-base font-bold break-words">
                          <span className="inline-block max-w-full whitespace-normal break-words px-3 py-0.5 rounded-xl bg-indigo-50/90 border border-indigo-200/80 text-indigo-950 font-extrabold group-hover:bg-indigo-100/90 transition-all shadow-2xs">
                            {topic.title}
                          </span>
                        </h4>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                            topic.isLocked
                              ? 'bg-amber-50 text-amber-700 border border-amber-200/60'
                              : isFree
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                              : 'bg-blue-50 text-blue-700 border border-blue-200/60'
                          }`}
                        >
                          {topic.isLocked ? 'مقفل' : isFree ? 'مجاني' : 'مفتوح'}
                        </span>
                        <span className="rounded-md bg-slate-50 border border-slate-200/60 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                          تدريب مهارة
                        </span>
                      </div>
                      {topic.description ? (
                        <p className="line-clamp-1 text-xs text-slate-500 font-medium">{topic.description}</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100/80 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-400">تأسيس وتدريب</span>
                    <button
                      type="button"
                      onClick={() => onSelectTopicQuizzes(topic.id)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 shrink-0 shadow-xs cursor-pointer ${
                        topic.isLocked
                          ? 'bg-amber-50 text-amber-800 border border-amber-200/80 hover:bg-amber-100'
                          : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-2xs'
                      }`}
                    >
                      {topic.isLocked ? <Lock size={14} /> : <Target size={14} />}
                      <span>{topic.isLocked ? 'فتح الباقة' : 'تدرب على هذه المهارة'}</span>
                      <ChevronRight size={14} className="rotate-180" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}
      {foundationMore}
    </div>
  );
}
