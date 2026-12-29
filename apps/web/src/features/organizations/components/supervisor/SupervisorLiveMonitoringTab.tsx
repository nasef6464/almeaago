import { Activity } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { LiveMonitoringSession } from '../../hooks/useSupervisorDashboard';
import type { SchoolClass } from '../../api/organizations-client';

interface Props {
 sessions: LiveMonitoringSession[]; loaded:boolean; busy:boolean; error:string;
 classes:SchoolClass[]; onRetry:()=>void;
}
export function SupervisorLiveMonitoringTab({sessions,loaded,busy,error,classes,onRetry}:Props){
 return <section className="space-y-4 rounded-2xl border bg-white p-5">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div><h2 className="flex items-center gap-2 text-lg font-black"><Activity className="text-indigo-600"/>مراقبة الحصص النشطة</h2>
   <p className="text-sm text-slate-600">تابع الحصص القائمة في نطاقك. يتم تحديث القائمة دوريًا، وعرض السبورة لا يكشف إجابات الطلاب الفردية.</p></div>
   <button type="button" onClick={onRetry} className="rounded-xl border px-3 py-2 text-sm font-bold">تحديث</button>
  </div>
  {error?<p role="alert" className="text-sm text-rose-800">{error}</p>:!loaded&&busy?<p role="status">جارٍ تحميل الحصص…</p>:loaded?<><p className="text-sm font-bold text-emerald-800">{sessions.length} حصة نشطة</p>
   {!sessions.length?<p className="py-8 text-center text-slate-600">لا توجد حصص نشطة الآن.</p>:<div className="grid gap-3 md:grid-cols-2">{sessions.map(session=><article key={session.id} className="space-y-2 rounded-xl border p-3">
    <h3 className="font-bold">{classes.find(c=>c.id===session.classId)?.name||'حصة صفية'}</h3>
    <p className="text-sm">{session.day} · الحصة {session.period??'—'} · {session.totalQuestions} سؤال منشور</p>
    <Link to={`/classroom/${encodeURIComponent(session.id)}/projector`} className="inline-block rounded-lg bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-800">فتح شاشة المتابعة الآمنة</Link>
   </article>)}</div>}
  </>:null}
 </section>;
}
