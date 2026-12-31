import { TrainerDirectoryToolbar } from '../TrainerDirectoryToolbar';
import { Loader2, Trash2, Video } from 'lucide-react';
import { useTrainerDashboard } from '../TrainerDashboardContext';
import { statusLabel } from '../trainerDashboardUtils';

export function TrainerLiveSessionsTab() {
  const { liveLessons, liveDirectory, setShowScheduleLiveModal, handleLessonWorkflow, handleDeleteLesson } = useTrainerDashboard();

  return (
    <div className="mt-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900">اللقاءات التدريبية الحية</h2>
          <p className="text-xs text-slate-500 mt-0.5">إدارة دروس البث المباشر المجدولة وحالة مراجعتها في المنصة.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowScheduleLiveModal(true)}
          className="flex items-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-600 px-4 py-2.5 text-xs font-black text-white shadow-sm"
        >
          <Video size={16} /> جدولة لقاء جديد
        </button>
      </div>

      <TrainerDirectoryToolbar label="اللقاءات المباشرة" controls={liveDirectory} />
      {liveDirectory.failed || liveDirectory.tooLong ? null : liveDirectory.loading ? (
        <div className="flex items-center justify-center p-10 text-slate-500 text-xs font-bold gap-2">
          <Loader2 size={16} className="animate-spin" /> جارٍ تحميل اللقاءات المباشرة...
        </div>
      ) : liveLessons.length === 0 ? (
        <div className="rounded-3xl border border-slate-100 bg-white p-8 text-center text-xs font-bold text-slate-500">
          {liveDirectory.search.trim() ? 'لا توجد نتائج مطابقة للبحث.' : 'لا توجد لقاءات مباشرة مجدولة حالياً.'}
        </div>
      ) : (
        <div className="space-y-4">
          {liveLessons.map((ls) => (
            <div
              key={ls.id}
              className="min-w-0 [overflow-wrap:anywhere] rounded-3xl border border-slate-100 bg-white p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700 font-black">
                  <Video size={22} />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-black text-slate-700">
                      {statusLabel(ls.workflowStatus)}
                    </span>
                    <span className="text-xs font-bold text-slate-500">
                      {ls.type} · {Math.round((ls.durationSeconds || 0) / 60)} دقيقة
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-base font-black text-slate-900">{ls.title}</h3>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {ls.workflowStatus !== 'approved' && (
                  <button
                    type="button"
                    onClick={() => handleLessonWorkflow(ls)}
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100"
                  >
                    {ls.workflowStatus === 'pending_review' ? 'سحب للمسودة' : 'إرسال للمراجعة'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDeleteLesson(ls)}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  title="حذف اللقاء"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
