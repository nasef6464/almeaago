import { useEffect, useState } from 'react';
import { CalendarDays, Copy, ExternalLink, Loader2, RefreshCw, Search, Video } from 'lucide-react';
import { classroomClient } from '../../classroom/api/classroom-client';
import type { ClassroomSession, ClassroomSessionStatus } from '../../classroom/api/classroom-types';

const sessionStatuses: Record<ClassroomSessionStatus, { label: string; color: string }> = {
  draft: { label: 'مسودة', color: 'bg-gray-100 text-gray-700' },
  scheduled: { label: 'مجدولة', color: 'bg-indigo-50 text-indigo-700' },
  live: { label: 'مباشرة الآن', color: 'bg-rose-50 text-rose-700' },
  ended: { label: 'انتهت', color: 'bg-slate-100 text-slate-700' },
  archived: { label: 'مؤرشفة', color: 'bg-gray-100 text-gray-700' },
};

export function LiveSessionsManager({ schoolId }: { schoolId: string }) {
  const [result, setResult] = useState<{
    schoolId: string;
    sessions: ClassroomSession[];
    error: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [copyFeedback, setCopyFeedback] = useState('');

  useEffect(() => {
    if (!schoolId) return;
    const controller = new AbortController();
    setResult(null);
    classroomClient.teacherSessions(schoolId, controller.signal)
      .then(response => {
        if (controller.signal.aborted) return;
        setResult({ schoolId, sessions: response.sessions.filter(s => s.schoolId === schoolId && s.status!=='ended' && s.status!=='archived'), error: '' });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setResult({ schoolId, sessions: [], error: error instanceof Error ? error.message : 'تعذر تحميل الحصص المباشرة للمدرسة' });
      });
    return () => controller.abort();
  }, [schoolId, reloadKey]);

  const current = result?.schoolId === schoolId ? result : null;
  const query = searchQuery.trim().toLowerCase();
  const filtered = current?.sessions.filter(session => !query || [
    session.day,
    session.period == null ? '' : `الحصة ${session.period}`,
    sessionStatuses[session.status]?.label || '',
  ].some(value => value.toLowerCase().includes(query))) || [];

  const copyMeetingLink = async (url: string) => {
    try{await navigator.clipboard.writeText(new URL(url,window.location.origin).toString());setCopyFeedback('✅ تم نسخ رابط دخول الطالب إلى الحافظة.');}
    catch{setCopyFeedback('تعذر نسخ رابط الحصة.');}
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {copyFeedback ? (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">
          {copyFeedback}
        </div>
      ) : null}
      <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <label className="relative block sm:max-w-80">
          <Search size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            aria-label="البحث في الحصص"
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
            placeholder="بحث باليوم أو رقم الحصة أو حالتها…"
            className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2 pr-9 pl-3 text-xs focus:border-indigo-500 focus:outline-none"
          />
        </label>
      </div>

      {!schoolId ? (
        <p className="rounded-2xl border border-gray-100 bg-gray-50 p-8 text-center text-sm text-gray-600">اختر مدرسة لعرض حصصها.</p>
      ) : !current ? (
        <div role="status" className="flex items-center justify-center gap-2 rounded-2xl border border-gray-100 bg-gray-50 p-12 text-sm text-gray-500">
          <Loader2 size={18} className="animate-spin text-indigo-600" />
          جاري تحميل الحصص المباشرة...
        </div>
      ) : current.error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center text-rose-800">
          <div className="mb-1 text-sm font-bold">فشل تحميل الحصص المباشرة</div>
          <p className="mb-4 text-xs text-rose-600">{current.error}</p>
          <button
            type="button"
            onClick={() => setReloadKey(k => k + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700"
          >
            <RefreshCw size={14} />
            إعادة المحاولة
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-gray-100 bg-gray-50 p-10 text-center">
          <Video size={36} className="mx-auto mb-3 text-gray-300" />
          <p className="font-bold text-gray-500">
            {current.sessions.length ? 'لا توجد حصص تطابق بحثك.' : 'لا توجد حصص تفاعلية في القائمة لهذه المدرسة.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(session => {
            const status = sessionStatuses[session.status] || { label: 'الحالة غير متاحة', color: 'bg-gray-100 text-gray-700' };
            const sessionUrl = `/classroom/${session.id}`;
            return (
              <article key={session.id} className="flex flex-col justify-between rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-gray-900">حصة تفاعلية داخل المنصة</h3>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${status.color}`}>{status.label}</span>
                  </div>
                  <div className="flex items-center gap-2 border-t border-gray-50 pt-3 text-xs text-gray-600">
                    <CalendarDays size={13} className="shrink-0 text-gray-400" />
                    <span>{session.day || 'اليوم غير محدد'}{session.period == null ? '' : ` • الحصة ${session.period}`}</span>
                  </div>
                </div>
                {session.status==='live'&&<div className="mt-5 flex gap-2 border-t border-gray-100 pt-3">
                  <a
                    href={sessionUrl+"/projector"}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-xs font-black text-white shadow-xs hover:bg-indigo-700"
                  >
                    <ExternalLink size={13} />
                    فتح شاشة المتابعة الآمنة
                  </a>
                  <button type="button" onClick={() => copyMeetingLink(sessionUrl)} className="rounded-xl border border-gray-200 p-2 text-gray-600 hover:bg-gray-100" aria-label="نسخ الرابط" title="نسخ الرابط">
                    <Copy size={14} />
                  </button>
                </div>}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
