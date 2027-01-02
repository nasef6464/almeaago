import React, { useCallback, useEffect, useState } from 'react';
import { Brain } from 'lucide-react';
import { learningClient, type SkillProgressPage } from '../../api/learning-client';
import { GoalCoverageCard } from '../../components/GoalCoverageCard';
import { useAuth } from '../../../auth/state/AuthProvider';
import { contentClient } from '../../../content/api/content-client';
import type { TaxonomyCore } from '../../../content/api/content-types';
import { DailyLearningActionCard } from './DailyLearningActionCard';
import { ExamReadinessChecklistCard } from './ExamReadinessChecklistCard';
import { SmartPathProgressRows } from './SmartPathProgressRows';

type Read<T> = { status: 'pending' } | { status: 'failed' } | { status: 'loaded'; value: T };
function useScopedRead<T>(load: (signal: AbortSignal) => Promise<T>): [Read<T>, () => void] {
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<Read<T>>({ status: 'pending' });
  useEffect(() => {
    const c = new AbortController();
    load(c.signal).then(value => { if (!c.signal.aborted) setRead({ status: 'loaded', value }); }).catch(() => { if (!c.signal.aborted) setRead({ status: 'failed' }); });
    return () => c.abort();
  }, [attempt, load]);
  return [read, () => { setRead({ status: 'pending' }); setAttempt(n => n + 1); }];
}
export const SmartPathTab: React.FC = () => { const { user } = useAuth(); return user?.id ? <SmartPathForLearner key={user.id} learnerId={user.id}/> : null; };
function SmartPathForLearner({learnerId}: {learnerId: string}) {
  const loadTax = useCallback((signal: AbortSignal) => contentClient.taxonomyCore(signal), []);
  const [taxRead, retryTax] = useScopedRead<TaxonomyCore>(loadTax);
  const [pathChoice, setSelectedPathId] = useState<string | null>(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const taxonomy = taxRead.status === 'loaded' ? taxRead.value : { paths: [], subjects: [] };
  const selectedPathId = pathChoice ?? taxonomy.paths[0]?.id ?? '';
  const subjects = taxonomy.subjects.filter(s => s.pathId === selectedPathId);
  return (
    <div className="space-y-6 animate-fade-in pb-16 w-full min-w-0" dir="rtl">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between bg-white dark:bg-slate-900 p-5 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-black">
            <Brain size={24} />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white">المسار الذكي التكيفي</h2>
            <p className="text-xs sm:text-sm font-bold text-gray-500 dark:text-slate-400 mt-0.5">
              تابع سجل المهارات، واعرف ما يحتاج دعمًا أو قياسًا إضافيًا وروابط التأسيس والتدريب المتاحة.
            </p>
          </div>
        </div>

        {/* Dropdown Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="اختيار المسار"
            value={selectedPathId}
            onChange={(e) => {
              setSelectedPathId(e.target.value);
              setSelectedSubjectId('');
            }}
            className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-200"
          >
            <option value="">اختر مسارًا</option>
            {taxonomy.paths.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="اختيار المادة"
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-200"
          >
            <option value="">كل المواد</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {taxRead.status === 'failed' ? <div role="alert" className="rounded-2xl border p-4">تعذر تحميل المسارات. <button type="button" className="underline" onClick={retryTax}>إعادة تحميل المسارات</button></div> : taxRead.status === 'pending' ? <p role="status">جارٍ تحميل المسارات...</p> : !selectedPathId ? <p>اختر مسارًا لعرض شواهد تعلمك.</p> : <SmartPathProgress key={JSON.stringify([learnerId, selectedPathId, selectedSubjectId])} learnerId={learnerId} pathId={selectedPathId} subjectId={selectedSubjectId}/>}
    </div>
  );
}
function SmartPathProgress({learnerId,pathId,subjectId}:{learnerId:string;pathId:string;subjectId:string}) {
  const load = useCallback((signal:AbortSignal)=>learningClient.progress(pathId,subjectId,1,50,signal),[pathId,subjectId]);
  const [read,retry] = useScopedRead<SkillProgressPage>(load);
  return <>
    <section className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/40">
      <h3 className="font-black">هل أنا مستعد للاختبار؟</h3>
      <p className="mt-1 text-sm">لا يمكن الحكم على جاهزية الاختبار من سجل المهارات وحده. تحتاج إلى تغطية هدف محدد وأدلة كافية وحديثة ونتائج قياس مناسبة. ما يلي يصف سجل تعلمك فقط.</p>
    </section>
    <GoalCoverageCard pathId={pathId} learnerId={learnerId} showUnavailable/>
    {read.status==='pending' ? <p role="status" className="rounded-2xl border p-4">جارٍ تحليل مستوى المهارات...</p> : read.status==='failed' ? <div role="alert" className="rounded-2xl border p-4">تعذر تحميل سجل المهارات. <button type="button" className="underline" onClick={retry}>إعادة تحميل سجل المهارات</button></div> : <><DailyLearningActionCard rows={read.value.items??[]} pathId={pathId} subjectId={subjectId}/><ExamReadinessChecklistCard rows={read.value.items??[]} hasMore={Boolean(read.value.hasMore)}/><SmartPathProgressRows rows={read.value.items??[]} hasMore={Boolean(read.value.hasMore)} pathId={pathId} subjectId={subjectId}/></>}
  </>;
}
