import type { ReactNode } from 'react';
import { ChevronRight, Lock, Play, Target } from 'lucide-react';
import type { LearnerTopicSummary } from '../../content/api/content-types';

interface LearningSpaceFoundationTabProps {
  mainTopics: LearnerTopicSummary[];
  foundationFilter: 'all' | 'free' | 'locked';
  onFilterChange: (filter: 'all' | 'free' | 'locked') => void;
  foundationHasMore: boolean;
  isTopicFree: (topic: LearnerTopicSummary) => boolean;
  onSelectTopic: (topicId: string) => void;
  foundationMore: ReactNode;
}

export function LearningSpaceFoundationTab({
  mainTopics,
  foundationFilter,
  onFilterChange,
  foundationHasMore,
  isTopicFree,
  onSelectTopic,
  foundationMore,
}: LearningSpaceFoundationTabProps) {
  return (
    <div className="col-span-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-xs">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900">مواضيع التأسيس الرئيسية</h2>
          <p className="text-xs font-bold text-slate-500">تأسيس ممنهج وشامل لكل مهارات ومفاهيم المادة</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onFilterChange('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
              foundationFilter === 'all'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            الكل ({mainTopics.length}{foundationHasMore ? ' معروض' : ''})
          </button>
          <button
            type="button"
            onClick={() => onFilterChange('free')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
              foundationFilter === 'free'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            المجاني ({mainTopics.filter(isTopicFree).length}{foundationHasMore ? ' معروض' : ''})
          </button>
          <button
            type="button"
            onClick={() => onFilterChange('locked')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
              foundationFilter === 'locked'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
            }`}
          >
            ضمن باقة ({mainTopics.filter((t) => t.isFree === false).length}{foundationHasMore ? ' معروض' : ''})
          </button>
        </div>
      </div>

      <div className="grid gap-3.5 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {mainTopics
          .filter((topic) => {
            if (foundationFilter === 'free') return isTopicFree(topic);
            if (foundationFilter === 'locked') return topic.isFree === false;
            return true;
          })
          .map((topic) => {
            const isFree = isTopicFree(topic);
            return (
              <article
                key={topic.id}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-white p-3.5 sm:p-4 transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer min-h-[96px] sm:min-h-[104px] shadow-xs ${
                  topic.isLocked ? 'border-amber-200 hover:border-amber-300' : 'border-slate-200/90 hover:border-indigo-400'
                }`}
              >
                <div className="flex items-start gap-3 w-full">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 shadow-xs ${
                      topic.isLocked
                        ? 'bg-amber-50 text-amber-600'
                        : isFree
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-indigo-50 text-indigo-600'
                    }`}
                  >
                    {topic.isLocked ? <Lock size={18} /> : isFree ? <Play size={18} className="fill-current" /> : <Target size={18} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectTopic(topic.id)}
                      className="block w-full text-right focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                    >
                      <h2 className="text-sm sm:text-base font-bold leading-snug break-words">
                        <span className="inline-block px-3 py-1 rounded-xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/60 text-blue-950 dark:text-blue-100 font-extrabold group-hover:bg-blue-100/90 group-hover:border-blue-300 group-hover:text-blue-900 transition-all shadow-2xs">
                          {topic.title}
                        </span>
                      </h2>
                      {topic.description ? (
                        <p className="mt-1 line-clamp-1 text-xs text-slate-500 font-medium">{topic.description}</p>
                      ) : null}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100/80 gap-2 w-full">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-black ${
                        topic.isLocked
                          ? 'bg-amber-50 text-amber-700 border border-amber-200/60'
                          : isFree
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                          : 'bg-indigo-50 text-indigo-700 border border-indigo-200/60'
                      }`}
                    >
                      {topic.isLocked ? 'مقفل' : isFree ? 'مجاني' : 'مفتوح'}
                    </span>
                    <span className="text-gray-300">•</span>
                    <span className="text-gray-500 text-[11px] font-medium">موضوع تأسيسي</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectTopic(topic.id)}
                    className={`shrink-0 inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-lg border transition-all ${
                      topic.isLocked
                        ? 'text-amber-700 bg-amber-50 border-amber-200/80 hover:bg-amber-100'
                        : 'text-indigo-700 bg-indigo-50 border-indigo-200/80 hover:bg-indigo-100'
                    }`}
                  >
                    <span>{topic.isLocked ? 'فتح الباقة' : 'ابدأ التأسيس'}</span>
                    <ChevronRight size={13} className="rotate-180 transition-transform group-hover:-translate-x-0.5" />
                  </button>
                </div>
              </article>
            );
          })}
      </div>
      {foundationMore}
    </div>
  );
}
