import { Activity } from 'lucide-react';
import type { LiveMonitoringSession } from '../../hooks/useSupervisorDashboard';

interface SupervisorLiveMonitoringTabProps {
  sessions: LiveMonitoringSession[];
  loaded: boolean;
  busy: boolean;
  error: string;
  alertTitle: string;
  alertBody: string;
  alertSending: boolean;
  alertFeedback: string;
  hasRoster: boolean;
  onRetry: () => void;
  onAlertTitleChange: (value: string) => void;
  onAlertBodyChange: (value: string) => void;
  onSendAlert: () => void;
}

export function SupervisorLiveMonitoringTab({
  sessions,
  loaded,
  busy,
  error,
  alertTitle,
  alertBody,
  alertSending,
  alertFeedback,
  hasRoster,
  onRetry,
  onAlertTitleChange,
  onAlertBodyChange,
  onSendAlert,
}: SupervisorLiveMonitoringTabProps) {
  const connectionState = error
    ? { label: 'غير متصل', box: 'border-rose-200 bg-rose-50 text-rose-700', dot: 'bg-rose-500' }
    : !loaded && busy
      ? { label: 'جاري الاتصال...', box: 'border-amber-200 bg-amber-50 text-amber-800', dot: 'bg-amber-500 animate-pulse' }
      : { label: `متصل (${sessions.length} نشط)`, box: 'border-emerald-100 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500 animate-pulse' };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
        <div className="mb-6 flex flex-col gap-4 border-b border-gray-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-black text-gray-900">
              <Activity className="animate-pulse text-rose-500" size={24} />
              شاشة المراقبة الحية للاختبارات
            </h2>
            <p className="mt-1 text-sm font-medium text-gray-500">
              تابع تقدم الطلاب في الاختبارات النشطة حالياً لحظة بلحظة
            </p>
          </div>
          <div className={`flex w-fit items-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold ${connectionState.box}`}>
            <span className={`h-2 w-2 rounded-full ${connectionState.dot}`}></span>
            {connectionState.label}
          </div>
        </div>
        {error ? (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : busy && !loaded ? (
          <div role="status" className="py-10 text-center text-xs font-bold text-gray-500">
            جاري تحديث شاشة المراقبة الحية...
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {sessions.length === 0 ? (
              <div className="col-span-1 py-12 text-center text-gray-500 md:col-span-2 lg:col-span-3">
                <Activity className="mx-auto mb-2 text-slate-300" size={36} />
                <p className="font-bold">لا يوجد اختبارات نشطة حالياً.</p>
                <p className="mt-1 text-xs text-gray-400">ستظهر الاختبارات الجارية تلقائياً بمجرد بدء الطلاب لأي اختبار مدرسي موجه.</p>
              </div>
            ) : (
              sessions.map((session) => (
                <div key={session.id} className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-emerald-800">{session.title}</span>
                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white">نشط</span>
                  </div>
                  {session.pin ? <p className="text-[11px] font-bold text-slate-600">رمز الجلسة: {session.pin}</p> : null}
                </div>
              ))
            )}
          </div>
        )}

        <div className="mt-6 border-t border-gray-100 pt-5 space-y-3">
          <h3 className="text-sm font-black text-gray-900">إرسال تنبيه فوري لطلاب المدرسة</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              aria-label="عنوان تنبيه الطلاب"
              value={alertTitle}
              onChange={(e) => onAlertTitleChange(e.target.value)}
              placeholder="عنوان التنبيه..."
              className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold text-gray-800"
            />
            <input
              type="text"
              aria-label="نص تنبيه الطلاب"
              value={alertBody}
              onChange={(e) => onAlertBodyChange(e.target.value)}
              placeholder="محتوى التنبيه لطلاب النطاق..."
              className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold text-gray-800"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onSendAlert}
              disabled={alertSending || !alertTitle.trim() || !alertBody.trim() || !hasRoster}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              {alertSending ? 'جاري الإرسال...' : 'إرسال تنبيه للطلاب'}
            </button>
            {alertFeedback ? <span className="text-xs font-bold text-slate-700">{alertFeedback}</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
