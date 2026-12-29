import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { ReportsPage } from './ReportsPage';
import { OwnerIntelligenceGoals } from '../components/OwnerIntelligenceGoals';
import { OwnerIntelligenceSchools } from '../components/OwnerIntelligenceSchools';
import { OwnerIntelligenceSkills } from '../components/OwnerIntelligenceSkills';
import { OwnerIntelligenceOverview } from '../components/OwnerIntelligenceOverview';
import { OwnerContentQualityPanel } from '../components/OwnerContentQualityPanel';

/** Keep the existing report journey; only mount the selected view. */
export function OwnerReportsPage() {
  const { user, loading } = useAuth();
  const [params, setParams] = useSearchParams();
  if (loading || !user?.roles.includes('admin')) return <ReportsPage />;
  const intelligence = params.get('view') === 'intelligence';
  const tabs=[['overview','الصورة العامة'],['skills','المهارات والمواد'],['quality','جودة المحتوى والفجوات'],['readiness','الجاهزية والخطط'],['schools','المدارس والتدخلات'],['policy','السياسات والمراقبة']] as const;
  const tab=tabs.find(([key])=>key===params.get('tab'))?.[0]??'overview';
  function chooseTab(next:typeof tabs[number][0]) { const p=new URLSearchParams(params);p.set('view','intelligence');p.set('tab',next);setParams(p); }
  function choose(next: boolean) {
    const p = new URLSearchParams(params);
    if (next) { p.set('view', 'intelligence'); p.set('tab', 'overview'); }
    else { p.delete('view'); p.delete('tab'); }
    setParams(p);
  }
  return <div dir="rtl">
    <nav aria-label="أقسام تقارير مالك المنصة" className="mx-3 mt-3 flex flex-wrap gap-2 rounded-2xl border bg-white p-3 font-bold dark:bg-slate-900 sm:mx-6">
      <button type="button" aria-current={!intelligence ? 'page' : undefined} onClick={() => choose(false)} className={`min-h-11 rounded-xl px-4 py-2 ${!intelligence ? 'bg-indigo-700 text-white' : 'text-slate-700 dark:text-slate-200'}`}>تقارير نتائج الاختبارات</button>
      <button type="button" aria-current={intelligence ? 'page' : undefined} onClick={() => choose(true)} className={`min-h-11 rounded-xl px-4 py-2 ${intelligence ? 'bg-indigo-700 text-white' : 'text-slate-700 dark:text-slate-200'}`}>ذكاء التعلم والجاهزية</button>
    </nav>
    {intelligence ? <>
      <nav aria-label="تبويبات ذكاء التعلم" className="mx-3 mt-3 flex flex-wrap gap-2 font-bold sm:mx-6">
        {tabs.map(([key,label])=><button key={key} type="button" onClick={()=>chooseTab(key)} aria-current={tab===key?'page':undefined} className={`min-h-11 rounded-xl border px-4 ${tab===key?'bg-indigo-700 text-white':'bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-100'}`}>{label}</button>)}
      </nav>
      {tab==='quality'?<OwnerContentQualityPanel actorId={user.id} key={user.id}/>:tab==='skills'?<OwnerIntelligenceSkills actorId={user.id} key={user.id}/>:tab==='schools'?<OwnerIntelligenceSchools actorId={user.id} key={user.id}/>:tab==='policy'||tab==='readiness'?<OwnerIntelligenceGoals actorId={user.id} mode={tab} key={`${user.id}:${tab}`}/>:<OwnerIntelligenceOverview actorId={user.id} key={user.id}/>}
    </> : <ReportsPage />}
  </div>;
}
