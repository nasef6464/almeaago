import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { OwnerCTTDiagnostic } from './OwnerCTTDiagnostic';
import { OwnerIntelligenceScopeFilters, useOwnerIntelligenceScope } from './OwnerIntelligenceScope';
import { reportingClient } from '../api/reporting-client';
import type { ContentQualityPage } from '../api/reporting-types';

export function OwnerContentQualityPanel({ actorId }: { actorId: string }) {
  const selected=useOwnerIntelligenceScope(actorId);
  const {path,subject,taxonomy,taxonomyError,valid}=selected;
  const [pagination, setPagination] = useState({ scope: '', page: 1 });
  const scope = JSON.stringify([actorId, path, subject]);
  const page = pagination.scope === scope ? pagination.page : 1;
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([scope, page, retry]);
  const [read, setRead] = useState<{ key: string; data: ContentQualityPage | null; failed: boolean }>({ key: '', data: null, failed: false });
  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    reportingClient.contentQuality(path, subject, page, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (data.pathId !== path || data.subjectId !== subject || data.page !== page) { setRead({ key, data: null, failed: true }); return; }
      setRead({ key, data, failed: false });
    }).catch(() => { if (!controller.signal.aborted) setRead({ key, data: null, failed: true }); });
    return () => controller.abort();
  }, [valid, path, subject, page, key]);
  const data = valid && read.key === key ? read.data : null;
  const failed = valid && read.key === key && read.failed;
  return <main dir="rtl" className="mx-auto max-w-7xl space-y-5 p-3 sm:p-6">
    <header className="rounded-3xl bg-gradient-to-br from-indigo-700 to-slate-950 p-5 text-white sm:p-7">
      <p className="font-bold text-indigo-200">ذكاء التعلم والجاهزية</p>
      <h1 className="mt-2 text-2xl font-black">جودة المحتوى وفجوات بنك الأسئلة</h1>
      <p className="mt-2 text-sm leading-7 text-indigo-100">مخزون الأسئلة المنشورة لكل مهارة في المادة، بما فيها المهارات التي لا توجد لها أسئلة. هذا مؤشر للمحتوى، وليس حكمًا على إتقان الطالب أو جاهزيته.</p>
    </header>
    <OwnerIntelligenceScopeFilters scope={selected} label="جودة المحتوى"/>
    {!taxonomy && !taxonomyError && <p role="status">جارٍ تحميل المسارات والمواد…</p>}
    {taxonomy && !valid && <p className="rounded-2xl border bg-white p-4 dark:bg-slate-900">اختر مسارًا ومادة متاحة لعرض المخزون المنشور.</p>}
    {valid && !data && !failed && <p role="status">جارٍ تحميل جودة المحتوى…</p>}
    {failed && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">تعذر تحميل المؤشرات لهذا النطاق. <button type="button" className="font-bold underline" onClick={() => setRetry(x => x + 1)}>إعادة المحاولة</button></p>}
    {valid && <OwnerCTTDiagnostic key={`${path}:${subject}`} pathId={path} subjectId={subject}/>}
    {data && <>
      <section aria-label="ملخص المخزون المنشور" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['الأسئلة المنشورة',data.publishedQuestions],['المهارات النشطة',data.activeSkills],['مهارات بلا أسئلة منشورة',data.skillsWithoutQuestions],['أسئلة بلا مهارة مباشرة',data.questionsWithoutDirectSkill]].map(([label,value]) => <div key={label} className="rounded-2xl border bg-white p-4 dark:bg-slate-900"><p className="text-sm font-bold">{label}</p><p className="mt-2 text-2xl font-black text-indigo-700 dark:text-indigo-300">{value}</p></div>)}
      </section>
      <section className="rounded-2xl border bg-white p-4 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">التغطية لكل مهارة</h2><button type="button" onClick={() => setRetry(x => x + 1)} className="min-h-11 rounded-xl border px-3 font-bold">تحديث</button></div>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">قد يُربط السؤال بأكثر من مهارة، لذلك لا تُجمع أعداد الصفوف كعدد أسئلة فريد. الأسئلة الخاصة بالمدارس والمعلمين غير محسوبة.</p>
        {data.items.length === 0 ? <p className="mt-4">لا توجد مهارات في هذه الصفحة.</p> : <ul className="mt-4 divide-y dark:divide-slate-700">{data.items.map(skill => <li key={skill.skillId} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words font-bold">{skill.name}</p><p className="text-xs text-slate-500 dark:text-slate-300">{skill.kind === 'main' ? 'مهارة رئيسية' : 'مهارة فرعية'}{skill.hasActiveChildren ? ' · لها مهارات فرعية' : ''}</p></div><div className="flex flex-wrap items-center gap-2"><span className={`rounded-xl px-3 py-2 text-sm font-bold ${skill.publishedQuestionCount === 0 ? 'bg-amber-100 text-amber-900' : 'bg-indigo-100 text-indigo-900'}`}>{skill.publishedQuestionCount === 0 ? 'لا توجد أسئلة منشورة' : `${skill.publishedQuestionCount} سؤال منشور`}</span><Link to={'/admin-dashboard/questions?' + new URLSearchParams({ pathId: path, subjectId: subject, skillId: skill.skillId })} className="rounded-xl border px-3 py-2 text-sm font-bold text-indigo-700 dark:text-indigo-300">فتح بنك الأسئلة</Link></div></li>)}</ul>}
        <nav aria-label="صفحات تغطية المهارات" className="mt-4 flex items-center gap-3"><button type="button" disabled={page<=1} onClick={() => setPagination({scope,page:page-1})} className="min-h-11 rounded-xl border px-3 disabled:opacity-40">السابق</button><span>صفحة {page}</span><button type="button" disabled={!data.hasMore} onClick={() => setPagination({scope,page:page+1})} className="min-h-11 rounded-xl border px-3 disabled:opacity-40">التالي</button></nav>
      </section>
    </>}
  </main>;
}
