import React from 'react';
import { TruncationNotice } from '../../../../shared/components/TruncationNotice';
import type { CourseQAItem, CourseQAReply } from './useCourseOverviewQA';

interface CourseOverviewQaTabProps {
  userId?: string | null;
  qaItems: CourseQAItem[];
  qaLoading: boolean;
  qaError: string;
  newQuestionText: string;
  onChangeNewQuestionText: (value: string) => void;
  qaSubmitting: boolean;
  openRepliesId: string;
  repliesByQuestion: Record<string, CourseQAReply[]>;
  replyDrafts: Record<string, string>;
  onChangeReplyDraft: (questionId: string, value: string) => void;
  onSubmitQuestion: (e: React.FormEvent) => void;
  onResolveQuestion: (questionId: string) => void;
  onToggleReplies: (questionId: string) => void;
  onSubmitReply: (questionId: string) => void;
  onNavigateBookSession: () => void;
  qaHasMore?: boolean;
  qaLoadingMore?: boolean;
  onLoadMoreQA?: () => void;
  repliesTruncatedByQuestion?: Record<string, boolean>;
}

export function CourseOverviewQaTab({
  userId,
  qaItems,
  qaLoading,
  qaError,
  newQuestionText,
  onChangeNewQuestionText,
  qaSubmitting,
  openRepliesId,
  repliesByQuestion,
  replyDrafts,
  onChangeReplyDraft,
  onSubmitQuestion,
  onResolveQuestion,
  onToggleReplies,
  onSubmitReply,
  onNavigateBookSession,
  qaHasMore,
  qaLoadingMore,
  onLoadMoreQA,
  repliesTruncatedByQuestion,
}: CourseOverviewQaTabProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-4 text-sm leading-7 text-indigo-800">
        اطرح استفسارك حول دروس الدورة، وتابع ردود المدربين والطلاب مباشرة. لحجز حصة خاصة فردية استخدم{' '}
        <button
          type="button"
          onClick={onNavigateBookSession}
          className="font-black underline hover:text-indigo-950"
        >
          صفحة حجز الحصص
        </button>
        .
      </div>

      {!userId ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-sm font-bold text-slate-600">
          سجّل الدخول لطرح الأسئلة ومتابعة نقاشات الدورة.
        </div>
      ) : (
        <>
          {qaError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
              {qaError}
            </div>
          )}
          <form onSubmit={onSubmitQuestion} className="flex flex-col sm:flex-row gap-3 mb-6">
            <input
              type="text"
              value={newQuestionText}
              onChange={(e) => onChangeNewQuestionText(e.target.value)}
              placeholder="اكتب سؤالك أو استفسارك حول الدورة..."
              className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={qaSubmitting}
              className="bg-indigo-600 text-white px-6 py-3 rounded-xl hover:bg-indigo-700 transition-colors font-bold text-sm disabled:opacity-60"
            >
              {qaSubmitting ? 'جاري الإرسال...' : 'إرسال السؤال'}
            </button>
          </form>

          {qaLoading ? (
            <p role="status" className="text-center text-sm font-bold text-slate-500 py-6">
              جاري تحميل النقاشات...
            </p>
          ) : qaItems.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm font-bold text-slate-500">
              لا توجد أسئلة مسجلة لهذه الدورة بعد. كن أول من يطرح سؤالاً!
            </p>
          ) : (
            <div className="space-y-3">
              {qaItems.map((item) => {
                const isExpanded = openRepliesId === item.id;
                const threadReplies = repliesByQuestion[item.id] || [];
                return (
                  <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-black text-slate-700">{item.authorName}</span>
                      <div className="flex items-center gap-2">
                        {item.isResolved ? (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-black text-emerald-700">تم الحل</span>
                        ) : item.authorId === userId && (
                          <button
                            type="button"
                            onClick={() => onResolveQuestion(item.id)}
                            className="rounded-lg border border-emerald-200 px-2.5 py-1 font-bold text-emerald-700 hover:bg-emerald-50"
                          >
                            تحديد كمحلول
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleReplies(item.id)}
                          className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-200"
                        >
                          الردود ({item.repliesCount})
                        </button>
                      </div>
                    </div>
                    <p className="text-sm font-bold text-slate-900">{item.question}</p>
                    {item.latestReply && !isExpanded && (
                      <div className="rounded-xl bg-emerald-50/70 p-3 text-xs text-slate-700">
                        <span className="font-black text-emerald-800">{item.latestReplyBy || 'المدرب'}: </span>
                        {item.latestReply}
                      </div>
                    )}
                    {isExpanded && (
                      <div className="space-y-2 border-t border-slate-100 pt-3">
                        {repliesTruncatedByQuestion?.[item.id] ? (
                          <TruncationNotice shown={threadReplies.length} label="الردود" />
                        ) : null}
                        {threadReplies.map((rep) => (
                          <div
                            key={rep.id}
                            className={`rounded-xl p-3 text-xs ${
                              rep.isInstructor ? 'bg-indigo-50 border border-indigo-100' : 'bg-slate-50'
                            }`}
                          >
                            <span className="font-black text-slate-900">
                              {rep.authorName}{rep.isInstructor ? ' (مدرب)' : ''}:{' '}
                            </span>
                            <span className="text-slate-700">{rep.body}</span>
                          </div>
                        ))}
                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            value={replyDrafts[item.id] || ''}
                            onChange={(e) => onChangeReplyDraft(item.id, e.target.value)}
                            placeholder="أضف رداً..."
                            className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => onSubmitReply(item.id)}
                            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700"
                          >
                            رد
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
              {qaHasMore && onLoadMoreQA ? (
                <button
                  type="button"
                  disabled={qaLoadingMore}
                  onClick={onLoadMoreQA}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                >
                  {qaLoadingMore ? 'جاري تحميل أسئلة أقدم...' : 'عرض أسئلة أقدم'}
                </button>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
