import { Loader2, RefreshCcw, Send } from 'lucide-react';
import { TruncationNotice } from '../../../../../shared/components/TruncationNotice';
import { useTrainerDashboard } from '../TrainerDashboardContext';

export function TrainerQaTab() {
  const { qaItems, qaLoading, qaTotal, qaHasMore, qaLoadingMore, loadMoreQa, qaRepliesById, qaRepliesTruncatedById, qaReplyDrafts, setQaReplyDrafts, loadQa, handleLoadQaReplies, handleSendQaReply, handleResolveQa } = useTrainerDashboard();

  return (
    <div className="mt-6 space-y-4">
      {qaHasMore ? (
        <>
          <TruncationNotice shown={qaItems.length} total={qaTotal} label="الاستفسارات" />
          <button type="button" disabled={qaLoadingMore} onClick={() => void loadMoreQa()} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-100 disabled:opacity-60">
            {qaLoadingMore ? 'جارٍ تحميل استفسارات أقدم...' : 'عرض استفسارات أقدم'}
          </button>
        </>
      ) : null}
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-black text-slate-900">استفسارات المتدربين وأسئلة الدروس</h2>
        <button
          type="button"
          onClick={() => loadQa()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCcw size={13} /> تحديث
        </button>
      </div>
      {qaLoading ? (
        <div className="flex items-center justify-center p-10 text-slate-500 text-xs font-bold gap-2">
          <Loader2 size={16} className="animate-spin" /> جارٍ تحميل الاستفسارات...
        </div>
      ) : qaItems.length === 0 ? (
        <div className="rounded-3xl border border-slate-100 bg-white p-8 text-center text-xs font-bold text-slate-500">
          لا توجد استفسارات من الطلاب حالياً.
        </div>
      ) : (
        <div className="space-y-3">
          {qaItems.map((item) => {
            const loadedReplies = qaRepliesById[item.id];
            return (
              <div key={item.id} className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-black text-xs">
                      {item.authorName.slice(0, 1)}
                    </div>
                    <div>
                      <b className="text-xs font-black text-slate-900 block">{item.authorName}</b>
                      <span className="text-[10px] text-slate-400 font-bold">
                        {item.courseTitle || item.subjectName} · {item.repliesCount} ردود
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                        item.isResolved
                          ? 'bg-emerald-50 text-emerald-700'
                          : item.hasAnswer
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {item.isResolved ? 'محلول ✓' : item.hasAnswer ? 'تم الرد' : 'بانتظار ردك'}
                    </span>
                    {!item.isResolved && (
                      <button
                        type="button"
                        onClick={() => handleResolveQa(item)}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-black text-emerald-700 hover:bg-emerald-100"
                      >
                        تحديد كمحلول
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-3 text-xs sm:text-sm font-bold text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-2xl border border-slate-100">
                  {item.question}
                </p>

                {item.latestReply && !loadedReplies && (
                  <div className="mt-3 mr-4 p-3 rounded-2xl bg-indigo-50 border border-indigo-100 text-xs font-bold text-indigo-900">
                    <b className="block font-black text-indigo-950 mb-1">{item.latestReplyBy || 'أحدث رد'}:</b>
                    {item.latestReply}
                  </div>
                )}

                {qaRepliesTruncatedById?.[item.id] ? (
                  <div className="mt-3 mr-4"><TruncationNotice shown={loadedReplies?.length ?? 0} label="الردود" /></div>
                ) : null}
                {loadedReplies && loadedReplies.length > 0 && (
                  <div className="mt-3 mr-4 space-y-2">
                    {loadedReplies.map((r) => (
                      <div key={r.id} className="p-3 rounded-2xl bg-indigo-50 border border-indigo-100 text-xs font-bold text-indigo-900">
                        <b className="block font-black text-indigo-950 mb-1">{r.authorName}:</b>
                        {r.body}
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoadQaReplies(item.id)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                  >
                    عرض كل الردود ({item.repliesCount})
                  </button>
                  <input
                    type="text"
                    value={qaReplyDrafts[item.id] || ''}
                    onChange={(e) => setQaReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="اكتب ردك التوجيهي للطالب..."
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSendQaReply(item)}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-black text-white hover:bg-indigo-700"
                  >
                    <Send size={13} /> إرسال الرد
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
