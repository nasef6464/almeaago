import{ArrowRight,BarChart3,CalendarDays,CheckCircle2,Compass,Download,Eye,FileText,Loader2,Map as MapIcon,Printer,RefreshCcw,Sparkles,Target,Users,X}from'lucide-react';
import{useEffect,useMemo,useState}from'react';
import{Link,useSearchParams}from'react-router-dom';

import{useAuth}from'../../auth/state/AuthProvider';
import{contentClient}from'../../content/api/content-client';
import type{TaxonomyCore}from'../../content/api/content-types';
import{learningClient,type MasteryGoal,type MasteryReadiness,type SkillProgress}from'../../learning/api/learning-client';
import{organizationsClient,type SchoolClass,type SchoolContext}from'../../organizations/api/organizations-client';
import{reportingClient}from'../api/reporting-client';
import type{ReportingOverview,ReportingQuery,ReportingResultPage}from'../api/reporting-types';
import{StudentSelectedSkillPanel}from'../student/StudentSelectedSkillPanel';
import type{StudentAggregatedSkill}from'../student/studentReportTypes';

function score(value:number){return `${Math.round(value)}%`}
function download(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url)}

export function ReportsPage({ embedded }: { embedded?: boolean } = {}){
 const{user,loading:authLoading}=useAuth();
 const[searchParams,setSearchParams]=useSearchParams();
 const requestedSchoolId=searchParams.get('schoolId')||'';
 const[contexts,setContexts]=useState<SchoolContext[]>([]);
 const[classes,setClasses]=useState<SchoolClass[]>([]);
 const[schoolId,setSchoolId]=useState('');
 const[classId,setClassId]=useState('');
 const[dateFrom,setDateFrom]=useState('');
 const[dateTo,setDateTo]=useState('');
 const[overview,setOverview]=useState<ReportingOverview|null>(null);
 const[results,setResults]=useState<ReportingResultPage|null>(null);
 const[busy,setBusy]=useState(true);
 const[exporting,setExporting]=useState(false);
 const[error,setError]=useState('');
 const[reload,setReload]=useState(0);
 const[taxonomy,setTaxonomy]=useState<TaxonomyCore>({paths:[],subjects:[]});
 const[pathId,setPathId]=useState(()=>searchParams.get('pathId')||'');
 const[subjectId,setSubjectId]=useState(()=>searchParams.get('subjectId')||'');
 const[selectedSkillId,setSelectedSkillId]=useState(()=>searchParams.get('skillId')||'');
 const[taxonomyLoaded,setTaxonomyLoaded]=useState(false);
 const[skillProgressRows,setSkillProgressRows]=useState<SkillProgress[]>([]);
 const[readiness,setReadiness]=useState<MasteryReadiness|null>(null);
 const[goals,setGoals]=useState<MasteryGoal[]>([]);
 const[skillMapOpen,setSkillMapOpen]=useState(false);
 const[printPreviewOpen,setPrintPreviewOpen]=useState(false);

 const isAdmin=Boolean(user?.roles.includes('admin'));
 const isStudent=Boolean(user?.roles.includes('student')&&!isAdmin);
 const supported=Boolean(user&&(isAdmin||isStudent||user.roles.includes('teacher')||user.roles.includes('supervisor')||user.roles.includes('school_admin')));
 const needsSchool=Boolean(user&&!isAdmin&&!isStudent);

 const studentSubjects=useMemo(()=>taxonomy.subjects.filter(row=>!pathId||row.pathId===pathId),[pathId,taxonomy.subjects]);

 useEffect(()=>{
  if(authLoading||!user||!isStudent)return;
  const controller=new AbortController();
  contentClient.taxonomyCore(controller.signal).then(data=>{setTaxonomy(data);setTaxonomyLoaded(true)}).catch(()=>{});
  return()=>controller.abort();
 },[authLoading,isStudent,user]);

 useEffect(()=>{
  if(taxonomyLoaded&&subjectId&&!studentSubjects.some(row=>row.id===subjectId))setSubjectId('');
 },[studentSubjects,subjectId,taxonomyLoaded]);

 useEffect(()=>{
  if(authLoading||!user||!needsSchool)return;
  const controller=new AbortController();
  organizationsClient.contexts(controller.signal).then(out=>{
   const rows=out.contexts.filter(x=>['teacher','supervisor','school_admin'].includes(x.role));
   setContexts(rows);
   if(requestedSchoolId){
    const requested=rows.find(x=>x.schoolId===requestedSchoolId);
    setSchoolId(requested?.schoolId||'');
    setClassId('');
    if(!requested)setError('المدرسة المطلوبة غير متاحة في نطاق هذا الحساب. اختر مدرسة من القائمة.');
   }else{
    setSchoolId(current=>current&&rows.some(x=>x.schoolId===current)?current:(rows[0]?.schoolId||''));
   }
  }).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل نطاقات المدارس')});
  return()=>controller.abort();
 },[authLoading,needsSchool,requestedSchoolId,user]);

 useEffect(()=>{
  if(!needsSchool||!schoolId){setClasses([]);setClassId('');return}
  const controller=new AbortController();
  organizationsClient.classes(schoolId,controller.signal).then(out=>{
   setClasses(out.classes);
   setClassId(current=>current&&out.classes.some(x=>x.id===current)?current:'');
  }).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل الفصول')});
  return()=>controller.abort();
 },[needsSchool,schoolId]);

 const query=useMemo<ReportingQuery>(()=>{
  const period={dateFrom:dateFrom||undefined,dateTo:dateTo||undefined};
  if(isStudent)return{...period,pathId:pathId||undefined,subjectId:subjectId||undefined,skillId:selectedSkillId||undefined};
  if(isAdmin)return period;
  return{...period,schoolId,classId:classId||undefined};
 },[classId,dateFrom,dateTo,isAdmin,isStudent,pathId,schoolId,selectedSkillId,subjectId]);

 useEffect(()=>{
  const paramSkill=searchParams.get('skillId')||'';
  if(paramSkill!==selectedSkillId)setSelectedSkillId(paramSkill);
 },[searchParams,selectedSkillId]);

 useEffect(()=>{
  if(authLoading||!user||!isStudent){
   setSkillProgressRows([]);setReadiness(null);setGoals([]);
   return;
  }
  const controller=new AbortController();
  const targetPath=pathId||taxonomy.paths[0]?.id||'';
  if(!targetPath){
   setSkillProgressRows([]);setReadiness(null);setGoals([]);
   return;
  }
  Promise.allSettled([
   learningClient.progress(targetPath,subjectId,1,50,controller.signal),
   learningClient.readiness(targetPath,subjectId,controller.signal),
   learningClient.goals(targetPath,subjectId,'active',1,20,controller.signal),
  ]).then(([progRes,readRes,goalsRes])=>{
   if(controller.signal.aborted)return;
   setSkillProgressRows(progRes.status==='fulfilled'?progRes.value.items:[]);
   setReadiness(readRes.status==='fulfilled'?readRes.value.readiness:null);
   setGoals(goalsRes.status==='fulfilled'?goalsRes.value.items:[]);
  });
  return()=>controller.abort();
 },[authLoading,isStudent,pathId,reload,subjectId,taxonomy.paths,user]);

 useEffect(()=>{
  if(authLoading||!user||!supported||(needsSchool&&!schoolId)){
   setOverview(null);setResults(null);setBusy(false);
   return;
  }
  const controller=new AbortController();setBusy(true);setError('');
  // Never show a previous path/subject/period (or school) as the current report
  // while the next HTTP reads are pending or if either read fails.
  setOverview(null);setResults(null);
  Promise.all([reportingClient.overview(query,controller.signal),reportingClient.results(query,1,20,controller.signal)])
   .then(([o,r])=>{setOverview(o);setResults(r)})
   .catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل التقارير')})
   .finally(()=>{if(!controller.signal.aborted)setBusy(false)});
  return()=>controller.abort();
 },[authLoading,needsSchool,query,reload,schoolId,supported,user]);

 async function exportCsv(){
  setExporting(true);setError('');
  try{const blob=await reportingClient.exportCsv(query);download(blob,schoolId?'school-assessment-results.csv':'assessment-results.csv')}
  catch(e){setError(e instanceof Error?e.message:'تعذر تصدير التقرير')}
  finally{setExporting(false)}
 }

 const selectedSkillData: StudentAggregatedSkill | null = useMemo(() => {
  if (!isStudent || !selectedSkillId) return null;
  const fromProgress = skillProgressRows.find((s) => s.skillId === selectedSkillId);
  if (fromProgress) {
   const subjName = taxonomy.subjects.find((sub) => sub.id === fromProgress.subjectId)?.name;
   const mappedStatus: StudentAggregatedSkill['status'] =
    fromProgress.status === 'mastered' || fromProgress.status === 'good'
     ? 'strong'
     : fromProgress.status === 'average'
      ? 'average'
      : 'weak';
   return {
    skillId: fromProgress.skillId,
    skill:
     fromProgress.skillTitle ||
     overview?.weakestSkills.find((w) => w.skillId === selectedSkillId)?.skillName ||
     fromProgress.skillId,
    parentSkill: subjName || undefined,
    mastery: Math.round(fromProgress.mastery),
    attempts: fromProgress.attempts,
    correctAttempts: Math.round((fromProgress.attempts * fromProgress.mastery) / 100),
    totalEvidence: fromProgress.evidenceCount,
    isReliable: fromProgress.evidenceCount >= 5,
    status: mappedStatus,
    pathId: fromProgress.pathId,
    subjectId: fromProgress.subjectId,
   };
  }
  const fromWeak = overview?.weakestSkills.find((w) => w.skillId === selectedSkillId);
  if (fromWeak) {
   return {
    skillId: fromWeak.skillId,
    skill: fromWeak.skillName,
    mastery: Math.round(fromWeak.mastery),
    attempts: fromWeak.evidenceCount,
    correctAttempts: Math.round((fromWeak.evidenceCount * fromWeak.mastery) / 100),
    totalEvidence: fromWeak.evidenceCount,
    isReliable: fromWeak.evidenceCount >= 5,
    status: fromWeak.mastery >= 80 ? 'strong' : fromWeak.mastery >= 60 ? 'average' : 'weak',
    pathId: pathId || undefined,
    subjectId: subjectId || undefined,
   };
  }
  return null;
 }, [isStudent, overview?.weakestSkills, pathId, selectedSkillId, skillProgressRows, subjectId, taxonomy.subjects]);

 if(authLoading)return <main dir="rtl" className="p-10 text-center font-black">جاري التحقق من الحساب...</main>;
 if(!user)return <main dir="rtl" className="p-10 text-center font-black text-rose-700">سجّل الدخول لعرض التقارير.</main>;
 if(!supported)return <main dir="rtl" className="p-10 text-center font-black text-rose-700">لا يوجد نطاق تقارير لهذا الدور.</main>;

 if(isStudent){
  const now=new Date();
  const toKey=(value:Date)=>value.toISOString().slice(0,10);
  const monthStart=new Date(now.getFullYear(),now.getMonth(),1);
  const quarterStart=new Date(now.getFullYear(),now.getMonth()-2,1);
  const activePreset=!dateFrom&&!dateTo?'all':dateFrom===toKey(monthStart)&&dateTo===toKey(now)?'month':dateFrom===toKey(quarterStart)&&dateTo===toKey(now)?'quarter':'custom';
  const applyPreset=(preset:'month'|'quarter'|'all')=>{
   if(preset==='all'){setDateFrom('');setDateTo('');return}
   setDateFrom(toKey(preset==='month'?monthStart:quarterStart));
   setDateTo(toKey(now));
  };
  const masteryTone=(value:number)=>value<50
   ?{label:'ابدأ بها',wrap:'border-rose-100 bg-rose-50',text:'text-rose-700',bar:'bg-rose-500'}
   :value<75
    ?{label:'راجعها قريبًا',wrap:'border-amber-100 bg-amber-50',text:'text-amber-700',bar:'bg-amber-500'}
    :{label:'مطمئنة',wrap:'border-emerald-100 bg-emerald-50',text:'text-emerald-700',bar:'bg-emerald-500'};

  const selectSkill = (nextSkillId: string) => {
   setSelectedSkillId(nextSkillId);
   const next = new URLSearchParams(searchParams);
   if (nextSkillId) next.set('skillId', nextSkillId);
   else next.delete('skillId');
   setSearchParams(next, { replace: true });
  };

  const ContainerTag = embedded ? 'div' : 'main';

  return <ContainerTag id="reports-print-area" dir="rtl" className={`mx-auto max-w-6xl space-y-6 ${embedded ? 'p-0 w-full' : 'px-3 pb-20 pt-5 sm:px-6'}`}>
   <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex items-center gap-3 sm:gap-4">
     {!embedded ? (
      <Link to="/dashboard" className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition" aria-label="العودة للوحة الطالب"><ArrowRight size={24}/></Link>
     ) : null}
     <div><h1 className="text-xl font-bold leading-tight text-gray-800 dark:text-white sm:text-2xl">تقارير الأداء</h1><p className="text-sm text-gray-500 dark:text-slate-400">تحليل مبسط لمستواك من نتائجك وأدلة الإتقان التي يسمح بها الخادم.</p></div>
    </div>
    <div className="flex flex-wrap gap-2 print:hidden">
     <button type="button" onClick={()=>setReload(x=>x+1)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-black text-slate-700 dark:text-slate-200 shadow-sm"><RefreshCcw size={15}/>تحديث</button>
     {overview?<button type="button" data-testid="report-print-preview-btn" onClick={()=>setPrintPreviewOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-black text-indigo-700 dark:text-indigo-300 shadow-sm"><Eye size={15}/>معاينة الطباعة / PDF</button>:null}
     {overview?.scope.canExport?<button type="button" onClick={()=>void exportCsv()} disabled={exporting} className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-100 dark:border-emerald-800 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-black text-emerald-700 dark:text-emerald-300 shadow-sm disabled:opacity-50">{exporting?<Loader2 size={15} className="animate-spin"/>:<Download size={15}/>}CSV</button>:null}
    </div>
   </header>

   <section className={`rounded-2xl border p-4 shadow-sm sm:p-5 ${pathId?'border-emerald-200/90 dark:border-emerald-900/60 bg-gradient-to-l from-emerald-50/60 via-white to-slate-50/50 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900':'border-amber-200/90 dark:border-amber-900/60 bg-gradient-to-l from-amber-50/60 via-white to-slate-50/50 dark:from-amber-950/40 dark:via-slate-900 dark:to-slate-900'}`}>
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
     <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm ${pathId?'bg-emerald-500':'bg-amber-500'}`}><Compass size={22}/></div>
      <div className="min-w-0 flex-1">
       <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-black ${pathId?'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300':'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'}`}>{pathId?'تقاريرك مرتبة حسب مسارك':'اختر مسارك لتضييق التقرير'}</span>
       <h2 className="mt-1 text-sm font-black leading-snug text-gray-900 dark:text-white sm:text-base">{pathId?`نركز الآن على ${taxonomy.paths.find(row=>row.id===pathId)?.name||'المسار المختار'}${subjectId?` — ${studentSubjects.find(row=>row.id===subjectId)?.name||''}`:''}.`:'يمكنك إبقاء التقرير شاملًا أو تحديد المسار والمادة.'}</h2>
      </div>
     </div>
     <div className="grid gap-2 sm:grid-cols-2 lg:min-w-[440px]">
      <select aria-label="مسار التقرير" value={pathId} onChange={e=>{setPathId(e.target.value);setSubjectId('')}} className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-black text-gray-700 dark:text-slate-100"><option value="">كل المسارات</option>{taxonomy.paths.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select>
      <select aria-label="مادة التقرير" value={subjectId} disabled={!pathId} onChange={e=>setSubjectId(e.target.value)} className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-black text-gray-700 dark:text-slate-100 disabled:bg-gray-50 dark:disabled:bg-slate-900/50"><option value="">كل مواد المسار</option>{studentSubjects.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select>
     </div>
    </div>
   </section>

   <section className="rounded-2xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm sm:p-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
     <div><div className="mb-1 inline-flex items-center gap-2 rounded-full bg-slate-50 dark:bg-slate-800 px-3 py-1 text-xs font-bold text-slate-500 dark:text-slate-400"><CalendarDays size={14}/>الفترة الزمنية</div><p className="text-xs font-bold text-gray-500 dark:text-slate-400">تصفية نتائجك حسب التاريخ دون إعادة بناء إتقان أو نتائج داخل المتصفح.</p></div>
     <div className="flex flex-wrap gap-1.5">
      <button type="button" onClick={()=>applyPreset('month')} className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${activePreset==='month'?'bg-indigo-600 text-white shadow-sm':'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>هذا الشهر</button>
      <button type="button" onClick={()=>applyPreset('quarter')} className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${activePreset==='quarter'?'bg-indigo-600 text-white shadow-sm':'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>آخر 3 أشهر</button>
      <button type="button" onClick={()=>applyPreset('all')} className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${activePreset==='all'?'bg-indigo-600 text-white shadow-sm':'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>كل الفترات</button>
      <button type="button" onClick={()=>{}} className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${activePreset==='custom'?'bg-indigo-600 text-white shadow-sm':'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>فترة مخصصة</button>
     </div>
    </div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
     <label className="text-xs font-black text-gray-600 dark:text-slate-400">من<input aria-label="بداية فترة التقرير" type="date" value={dateFrom} max={dateTo||undefined} onChange={e=>setDateFrom(e.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 font-bold text-gray-800 dark:text-slate-200"/></label>
     <label className="text-xs font-black text-gray-600 dark:text-slate-400">إلى<input aria-label="نهاية فترة التقرير" type="date" value={dateTo} min={dateFrom||undefined} onChange={e=>setDateTo(e.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 font-bold text-gray-800 dark:text-slate-200"/></label>
    </div>
    {dateFrom||dateTo?<div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 px-3 py-2 text-xs font-bold text-indigo-800 dark:text-indigo-200"><span>الفترة المطبقة: {dateFrom||'البداية'} — {dateTo||'اليوم'}</span><button type="button" onClick={()=>{setDateFrom('');setDateTo('')}} className="rounded-lg bg-white dark:bg-slate-800 px-2.5 py-1 font-black">مسح الفترة</button></div>:null}
   </section>

   {error?<div role="alert" className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/50 p-4 font-bold text-rose-700 dark:text-rose-300">{error}</div>:null}
   {busy?<div className="flex items-center justify-center gap-2 rounded-3xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 font-bold text-gray-500 dark:text-slate-400"><Loader2 size={18} className="animate-spin"/>جاري تحميل التقرير...</div>:overview?<>
    <div className="rounded-2xl border border-indigo-100 dark:border-indigo-900/60 bg-indigo-50/80 dark:bg-indigo-950/40 p-4">
     <div className="text-xs font-black text-indigo-700 dark:text-indigo-300">قراءة سريعة للتقرير</div>
     <p className="mt-1.5 text-xs font-bold leading-6 text-indigo-950 dark:text-indigo-200">
      تحليل مباشر لمستواك ونتائجك المعتمدة وخطة التطوير الأكاديمي.
     </p>
    </div>
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
     <div className="rounded-2xl border border-indigo-100 dark:border-indigo-900/60 bg-gradient-to-br from-indigo-50/70 to-white dark:from-indigo-950/40 dark:to-slate-900 p-4 text-center"><div className="text-2xl font-black text-indigo-700 dark:text-indigo-300">{score(overview.assessment.averageScore)}</div><div className="mt-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">الدرجة العامة</div></div>
     <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-center"><div className="text-2xl font-black text-gray-900 dark:text-white">{overview.assessment.resultCount}</div><div className="mt-1 text-[11px] font-bold text-gray-500 dark:text-slate-400">الاختبارات المنجزة</div></div>
     <div className="rounded-2xl border border-emerald-100 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-center"><div className="text-2xl font-black text-emerald-700 dark:text-emerald-300">{score(overview.assessment.passRate)}</div><div className="mt-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">نسبة الاجتياز</div></div>
     <div className="rounded-2xl border border-rose-100 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-4 text-center"><div className="text-2xl font-black text-rose-700 dark:text-rose-300">{overview.weakestSkills.length}</div><div className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">مهارات تحتاج تركيز</div></div>
    </section>

    {overview.scope.isTruncated||overview.assessment.resultsTruncated||overview.assessment.attemptsTruncated?<div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/50 p-4 text-sm font-bold leading-7 text-amber-900 dark:text-amber-200">هذا التقرير يستخدم حدود قراءة معلنة لحماية الأداء. الأرقام المعروضة تخص العينة المعلنة عند اتساع النطاق.</div>:null}

     <section className="rounded-3xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
       <div>
        <div className="mb-2 inline-flex rounded-full bg-slate-50 dark:bg-slate-800 px-3 py-1 text-xs font-black text-slate-500 dark:text-slate-400">حالة إتقان المهارات الحالية</div>
        <h2 className="text-xl font-black text-gray-900 dark:text-white">المهارات التي تبدأ بها</h2>
        {readiness && (
         <p className="mt-1 text-xs font-bold text-indigo-700 dark:text-indigo-300">
          الجاهزية الحالية: {readiness.reliableSkills} متقنة من {readiness.totalSkills} مهارة
          {goals.length > 0 ? ` · ${goals.length} أهداف نشطة` : ''}
         </p>
        )}
       </div>
       <div className="flex flex-wrap gap-2 self-start">
        {selectedSkillId ? (
         <button
          type="button"
          onClick={()=>selectSkill('')}
          className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100"
         >
          عرض كل المهارات
         </button>
        ) : null}
        <button
         type="button"
         onClick={()=>setSkillMapOpen(true)}
         className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-black text-slate-700 dark:text-slate-200 hover:bg-slate-50"
        >
         <MapIcon size={14}/>
         <span>خريطة المهارات</span>
        </button>
        <Link to={embedded ? "/dashboard?tab=plan" : "/plan"} className="rounded-xl bg-white dark:bg-slate-800 px-3 py-2 text-xs font-black text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-100 dark:ring-indigo-900/60 hover:bg-indigo-50 dark:hover:bg-slate-700">افتح خطتي</Link>
       </div>
      </div>

      {selectedSkillId && !overview.weakestSkills.some(row=>row.skillId===selectedSkillId) ? (
       <div data-testid="focused-skill-missing" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-bold leading-6 text-amber-900">
        المهارة المحددة من التقرير ليست ضمن قائمة المهارات الضعيفة الحالية (قد تكون أُتقنت أو لم تبلغ حد 3 أدلة بعد).
       </div>
      ) : null}

      {selectedSkillData && (
       <StudentSelectedSkillPanel
        skill={selectedSkillData}
        onClose={()=>selectSkill('')}
       />
      )}

      <div className="mt-5 space-y-2">
       {overview.weakestSkills.length?[...overview.weakestSkills].sort((a,b)=>(a.skillId===selectedSkillId?-1:b.skillId===selectedSkillId?1:0)).map(row=>{const tone=masteryTone(row.mastery);const isSelected=Boolean(selectedSkillId&&row.skillId===selectedSkillId);return <article key={row.skillId} data-testid={isSelected?'focused-skill-card':undefined} className={`rounded-2xl border p-3 transition ${tone.wrap} ${isSelected?'ring-2 ring-indigo-500 shadow-md':''} dark:bg-slate-850 dark:border-slate-800`}>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
         <div><div className="flex flex-wrap items-center gap-2">{isSelected?<span className="rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-black text-white">المهارة المحددة</span>:null}<span className={`rounded-full bg-white/70 dark:bg-slate-800 px-3 py-1 text-[11px] font-black ${tone.text}`}>{tone.label}</span><span className="text-[11px] font-bold text-gray-500 dark:text-slate-400">{row.evidenceCount} دليل</span></div><div className="mt-2 font-black leading-7 text-gray-900 dark:text-white">{row.skillName}</div><div className="mt-1 text-xs font-bold text-gray-500 dark:text-slate-400">متأثر بها {row.affectedStudents} طالب ضمن النطاق الحالي.</div></div>
         <div className="flex flex-wrap items-center gap-3">
          <div className={`w-14 text-center text-2xl font-black ${tone.text}`}>{score(row.mastery)}</div>
          <div className="h-2 w-24 overflow-hidden rounded-full bg-white/80 dark:bg-slate-800"><div className={`h-full rounded-full ${tone.bar}`} style={{width:`${Math.max(0,Math.min(100,row.mastery))}%`}}/></div>
          <button type="button" onClick={()=>selectSkill(row.skillId)} className="rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-black text-indigo-700 hover:bg-indigo-50">تفاصيل وحجز</button>
         </div>
        </div>
       </article>}):<div className="rounded-3xl border border-dashed border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-850 p-6 text-center text-sm font-bold leading-7 text-gray-500 dark:text-slate-400"><CheckCircle2 className="mx-auto mb-2 text-emerald-500" size={24}/>لا توجد مهارة تحقق شرط الأدلة والضعف في النطاق الحالي.</div>}
      </div>
     </section>

     {skillMapOpen && (
      <div role="dialog" aria-modal="true" aria-label="خريطة المهارات" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
       <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
         <h3 className="text-lg font-black text-slate-900">خريطة المهارات الكاملة</h3>
         <button type="button" aria-label="إغلاق خريطة المهارات" onClick={()=>setSkillMapOpen(false)} className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18}/></button>
        </div>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
         {(skillProgressRows.length > 0 ? skillProgressRows.map(s=>({id:s.skillId,name:s.skillTitle||s.skillId,mastery:Math.round(s.mastery),evidence:s.evidenceCount})) : overview.weakestSkills.map(w=>({id:w.skillId,name:w.skillName,mastery:Math.round(w.mastery),evidence:w.evidenceCount}))).map(item=>(
          <button
           key={item.id}
           type="button"
           onClick={()=>{selectSkill(item.id);setSkillMapOpen(false)}}
           className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 p-3 text-start hover:border-indigo-300 hover:bg-indigo-50/60"
          >
           <div className="min-w-0">
            <div className="truncate text-sm font-black text-slate-900">{item.name}</div>
            <div className="text-[11px] font-bold text-slate-500">{item.evidence} دليل قياس</div>
           </div>
           <span className="rounded-xl bg-white px-2.5 py-1 text-xs font-black text-indigo-700">{item.mastery}%</span>
          </button>
         ))}
         {skillProgressRows.length === 0 && overview.weakestSkills.length === 0 && (
          <p className="col-span-full py-6 text-center text-sm font-bold text-slate-500">لا توجد مهارات مقاسة في النطاق المحدد بعد.</p>
         )}
        </div>
       </div>
      </div>
     )}

    <section className="overflow-hidden rounded-3xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
     <div className="flex items-center justify-between gap-3 border-b border-gray-100 dark:border-slate-800 p-5"><div><h2 className="text-lg font-black text-gray-900 dark:text-white">أحدث النتائج</h2></div><Link to={embedded ? "/dashboard?tab=results" : "/assessment-results"} className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 px-3 py-2 text-xs font-black text-indigo-700 dark:text-indigo-300">اختباراتي</Link></div>
     {results?.items.length?<div className="divide-y divide-gray-100 dark:divide-slate-800">{results.items.map(row=><article key={row.attemptId} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center"><div><div className="font-black text-gray-900 dark:text-white">{row.title}</div><div className="mt-1 text-xs font-bold text-gray-500 dark:text-slate-400">{new Date(row.finalizedAt).toLocaleString('ar-SA')} · صحيح {row.correctAnswers} · خطأ {row.wrongAnswers} · دون إجابة {row.unanswered}</div></div><Link to={`/assessment-results/${row.attemptId}`} className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 px-4 py-2 text-center text-xl font-black text-indigo-700 dark:text-indigo-300">{score(row.score)}</Link></article>)}</div>:<div className="p-8 text-center text-sm font-bold text-gray-500 dark:text-slate-400">لا توجد نتائج في النطاق الحالي.</div>}
    </section>
   </>:null}
   {printPreviewOpen && overview ? (
    <ReportPrintPreviewModal
     title="تقرير الأداء التوثيقي للطالب"
     scopeLabel={`${taxonomy.paths.find(r=>r.id===pathId)?.name||'كل المسارات'}${subjectId?` · ${studentSubjects.find(r=>r.id===subjectId)?.name||''}`:''}`}
     dateFrom={dateFrom}
     dateTo={dateTo}
     overview={overview}
     results={results}
     onClose={()=>setPrintPreviewOpen(false)}
    />
   ) : null}
  </ContainerTag>;
 }

 return <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-gray-50 px-3 py-5 sm:px-6"><div className="mx-auto max-w-7xl space-y-5">
  <header className="rounded-3xl bg-gradient-to-br from-indigo-700 to-slate-950 p-5 text-white shadow-lg sm:p-7">
   <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><div className="text-xs font-black text-indigo-200">REPORTING</div><h1 className="mt-2 text-2xl font-black sm:text-3xl">{isStudent?'تقريري':'التقارير والتحليلات'}</h1><p className="mt-2 max-w-3xl text-sm leading-7 text-indigo-100">قراءات bounded من الحقائق المملوكة للدومينات. الأرقام المعروضة لا تنشئ حالة تعليمية جديدة ولا تغيّر نتيجة أو إتقان.</p></div><div className="flex flex-wrap gap-2 print:hidden"><button type="button" onClick={()=>setReload(x=>x+1)} className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-3 py-2 text-sm font-black"><RefreshCcw size={15}/>تحديث</button>{overview?<button type="button" data-testid="report-print-preview-btn" onClick={()=>setPrintPreviewOpen(true)} className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-3 py-2 text-sm font-black text-white hover:bg-white/20"><Eye size={15}/>معاينة الطباعة / PDF</button>:null}{overview?.scope.canExport?<button type="button" onClick={()=>void exportCsv()} disabled={exporting} className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-black text-slate-900 disabled:opacity-50">{exporting?<Loader2 size={15} className="animate-spin"/>:<Download size={15}/>}CSV</button>:null}</div></div>
  </header>

  {needsSchool?<section className="grid gap-3 rounded-2xl border bg-white p-4 shadow-sm md:grid-cols-2"><label className="text-sm font-black text-gray-700">المدرسة<select aria-label="مدرسة التقرير" value={schoolId} onChange={e=>{setSchoolId(e.target.value);setClassId('');setError('')}} className="mt-2 w-full rounded-xl border p-2.5 font-bold"><option value="">اختر مدرسة</option>{contexts.map(row=><option key={row.schoolId} value={row.schoolId}>{row.schoolName}</option>)}</select></label><label className="text-sm font-black text-gray-700">الفصل<select aria-label="فصل التقرير" value={classId} onChange={e=>setClassId(e.target.value)} className="mt-2 w-full rounded-xl border p-2.5 font-bold"><option value="">كل النطاق المسموح</option>{classes.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label></section>:null}

  <section className="rounded-2xl border bg-white p-4 shadow-sm">
   <div className="flex items-start gap-2"><CalendarDays className="mt-0.5 text-indigo-600" size={18}/><div><h2 className="text-sm font-black text-gray-800">الفترة الزمنية</h2><p className="mt-1 text-xs font-bold leading-6 text-gray-500">اختياري. يطبق النطاق نفسه على النظرة العامة والنتائج وCSV، ويظل التصفية داخل حدود الصلاحية الحالية.</p></div></div>
   <div className="mt-3 grid gap-3 sm:grid-cols-2">
    <label className="text-xs font-black text-gray-600">من<input aria-label="بداية فترة التقرير" type="date" value={dateFrom} max={dateTo||undefined} onChange={e=>setDateFrom(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 font-bold"/></label>
    <label className="text-xs font-black text-gray-600">إلى<input aria-label="نهاية فترة التقرير" type="date" value={dateTo} min={dateFrom||undefined} onChange={e=>setDateTo(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 font-bold"/></label>
   </div>
   {dateFrom||dateTo?<div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800"><span>الفترة المطبقة: {dateFrom||'البداية'} — {dateTo||'اليوم'}</span><button type="button" onClick={()=>{setDateFrom('');setDateTo('')}} className="rounded-lg bg-white px-2.5 py-1 font-black">مسح الفترة</button></div>:null}
  </section>

  {error?<div role="alert" className="rounded-2xl bg-rose-50 p-4 font-bold text-rose-700">{error}</div>:null}
  {busy?<div className="flex items-center justify-center gap-2 rounded-3xl border bg-white p-12 font-bold text-gray-500"><Loader2 size={18} className="animate-spin"/>جاري تحميل التقرير...</div>:overview?<>
   <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    <Metric icon={Users} label="الطلاب في النطاق" value={String(overview.scope.studentCount)} note={overview.scope.isTruncated?`العينة الحالية ${overview.scope.sampledStudentCount}`:'النطاق ضمن الحد'}/>
    <Metric icon={FileText} label={overview.scope.isTruncated?'نتائج عينة الطلاب':'النتائج'} value={String(overview.assessment.resultCount)} note={overview.assessment.resultsTruncated?`حساب المتوسط من أحدث ${overview.assessment.sampledResultCount}`:(overview.scope.isTruncated?'العدد داخل عينة الطلاب المعلنة':'كل النتائج ضمن النطاق')}/>
    <Metric icon={BarChart3} label="متوسط الدرجة" value={score(overview.assessment.averageScore)} note={`نجاح ${score(overview.assessment.passRate)}`}/>
    <Metric icon={Target} label="مهارات ضعيفة" value={String(overview.weakestSkills.length)} note="تظهر بعد 3 أدلة على الأقل"/>
   </section>

   {overview.scope.isTruncated||overview.assessment.resultsTruncated||overview.assessment.attemptsTruncated?<div className="rounded-2xl bg-amber-50 p-4 text-sm font-bold leading-7 text-amber-900">هذا التقرير يستخدم حدود قراءة معلنة لحماية الأداء. إجمالي الطلاب محفوظ منفصلًا عن العينة، وأرقام النتائج/المتوسط في النظرة العامة تخص عينة الطلاب المعلنة عند اتساع النطاق؛ قائمة النتائج والتصدير يعيدان تطبيق صلاحية النطاق كاملة بشكل مستقل.</div>:null}

   <section className="grid gap-5 xl:grid-cols-[.8fr_1.2fr]">
    <div className="rounded-3xl border bg-white p-5 shadow-sm"><h2 className="text-lg font-black">أضعف المهارات في العينة</h2>{overview.weakestSkills.length?<div className="mt-4 space-y-3">{overview.weakestSkills.map(row=><article key={row.skillId} className="rounded-2xl border bg-slate-50 p-4"><div className="flex items-start justify-between gap-3"><div><div className="font-black">{row.skillName}</div><div className="mt-1 text-xs font-bold text-gray-500">{row.evidenceCount} دليل · {row.affectedStudents} طالب</div></div><span className="rounded-xl bg-rose-50 px-3 py-2 font-black text-rose-700">{score(row.mastery)}</span></div></article>)}</div>:<div className="mt-4 rounded-2xl bg-emerald-50 p-5 text-sm font-bold text-emerald-700">لا توجد مهارة تحقق شرط الأدلة والضعف في العينة الحالية.</div>}</div>

    <div className="overflow-hidden rounded-3xl border bg-white shadow-sm"><div className="border-b p-5"><h2 className="text-lg font-black">أحدث النتائج</h2><p className="mt-1 text-xs font-bold text-gray-500">تفاصيل نتيجة مختصرة فقط؛ لا إجابات طالب أو answer keys.</p></div>{results?.items.length?<div className="divide-y">{results.items.map(row=><article key={row.attemptId} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center"><div><div className="font-black">{row.studentName?row.studentName+' · ':''}{row.title}</div><div className="mt-1 text-xs font-bold text-gray-500">{new Date(row.finalizedAt).toLocaleString('ar-SA')} · صحيح {row.correctAnswers} · خطأ {row.wrongAnswers} · دون إجابة {row.unanswered}</div></div><div className="rounded-xl bg-indigo-50 px-4 py-2 text-xl font-black text-indigo-700">{score(row.score)}</div></article>)}</div>:<div className="p-8 text-center text-sm font-bold text-gray-500">لا توجد نتائج في النطاق الحالي.</div>}</div>
   </section>
  </>:null}
  </div>
  {printPreviewOpen && overview ? (
   <ReportPrintPreviewModal
    title="تقرير التقييم والأداء المهني"
    scopeLabel={schoolId ? `${contexts.find(c=>c.schoolId===schoolId)?.schoolName||'مدرسة محددة'}${classId?` · ${classes.find(c=>c.id===classId)?.name||''}`:''}` : 'نطاق المنصة المصرّح'}
    dateFrom={dateFrom}
    dateTo={dateTo}
    overview={overview}
    results={results}
    onClose={()=>setPrintPreviewOpen(false)}
   />
  ) : null}
  </main>;
}

function ReportPrintPreviewModal({
 title,
 scopeLabel,
 dateFrom,
 dateTo,
 overview,
 results,
 onClose,
}: {
 title: string;
 scopeLabel: string;
 dateFrom: string;
 dateTo: string;
 overview: ReportingOverview;
 results: ReportingResultPage | null;
 onClose: () => void;
}) {
 return (
  <div role="dialog" aria-modal="true" aria-label={title} data-testid="report-print-preview" dir="rtl" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
   <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-5 print:max-h-none print:shadow-none print:rounded-none">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
     <div>
      <div className="text-xs font-black text-indigo-700">تقرير رسمي مقيد بالصلاحيات — حقائق الخادم المعتمدة</div>
      <h2 className="mt-1 text-xl font-black text-slate-900">{title}</h2>
      <p className="mt-1 text-xs font-bold text-slate-600">
       النطاق: {scopeLabel} · الفترة: {dateFrom || 'البداية'} — {dateTo || 'اليوم'} · تاريخ الإصدار: {new Date().toLocaleDateString('ar-SA')}
      </p>
     </div>
     <div className="flex items-center gap-2 print:hidden">
      <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white hover:bg-indigo-700">
       <Printer size={14} /> طباعة / حفظ PDF
      </button>
      <button type="button" onClick={onClose} aria-label="إغلاق معاينة الطباعة" className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-50">
       إغلاق
      </button>
     </div>
    </div>

    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
     <div className="rounded-2xl border border-slate-200 p-3">
      <div className="text-[11px] font-bold text-slate-500">الطلاب في النطاق</div>
      <div className="mt-1 text-lg font-black text-slate-900">{overview.scope.studentCount}</div>
     </div>
     <div className="rounded-2xl border border-slate-200 p-3">
      <div className="text-[11px] font-bold text-slate-500">النتائج الموثقة</div>
      <div className="mt-1 text-lg font-black text-slate-900">{overview.assessment.resultCount}</div>
     </div>
     <div className="rounded-2xl border border-slate-200 p-3">
      <div className="text-[11px] font-bold text-slate-500">متوسط الدرجة</div>
      <div className="mt-1 text-lg font-black text-slate-900">{score(overview.assessment.averageScore)}</div>
     </div>
     <div className="rounded-2xl border border-slate-200 p-3">
      <div className="text-[11px] font-bold text-slate-500">نسبة النجاح</div>
      <div className="mt-1 text-lg font-black text-slate-900">{score(overview.assessment.passRate)}</div>
     </div>
    </div>

    <div className="space-y-2">
     <h3 className="text-sm font-black text-slate-900">أبرز المهارات المحتاجة لدعم (3 أدلة على الأقل)</h3>
     {overview.weakestSkills.length ? (
      <div className="overflow-x-auto rounded-2xl border border-slate-200">
       <table className="w-full text-right text-xs">
        <thead className="bg-slate-50 font-black text-slate-600">
         <tr>
          <th className="px-3 py-2">المهارة</th>
          <th className="px-3 py-2">الإتقان</th>
          <th className="px-3 py-2">عدد الأدلة</th>
          <th className="px-3 py-2">الطلاب المتأثرون</th>
         </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
         {overview.weakestSkills.map((sk) => (
          <tr key={sk.skillId}>
           <td className="px-3 py-2 font-bold text-slate-900">{sk.skillName}</td>
           <td className="px-3 py-2 font-black text-rose-700">{score(sk.mastery)}</td>
           <td className="px-3 py-2">{sk.evidenceCount}</td>
           <td className="px-3 py-2">{sk.affectedStudents}</td>
          </tr>
         ))}
        </tbody>
       </table>
      </div>
     ) : (
      <p className="rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800">لا توجد مهارات ضعيفة مستوفية لحد الأدلة في هذا النطاق.</p>
     )}
    </div>

    <div className="space-y-2">
     <h3 className="text-sm font-black text-slate-900">سجل النتائج الأخيرة (بدون مفاتيح الإجابة)</h3>
     {results?.items.length ? (
      <div className="overflow-x-auto rounded-2xl border border-slate-200">
       <table className="w-full text-right text-xs">
        <thead className="bg-slate-50 font-black text-slate-600">
         <tr>
          <th className="px-3 py-2">التقييم</th>
          <th className="px-3 py-2">الطالب</th>
          <th className="px-3 py-2">الدرجة</th>
          <th className="px-3 py-2">صحيح / خطأ</th>
          <th className="px-3 py-2">التاريخ</th>
         </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
         {results.items.map((r) => (
          <tr key={r.attemptId}>
           <td className="px-3 py-2 font-bold text-slate-900">{r.title}</td>
           <td className="px-3 py-2">{r.studentName || '—'}</td>
           <td className="px-3 py-2 font-black text-indigo-700">{score(r.score)}</td>
           <td className="px-3 py-2">{r.correctAnswers} / {r.wrongAnswers}</td>
           <td className="px-3 py-2">{new Date(r.finalizedAt).toLocaleDateString('ar-SA')}</td>
          </tr>
         ))}
        </tbody>
       </table>
      </div>
     ) : (
      <p className="rounded-xl bg-slate-50 p-3 text-xs font-bold text-slate-500">لا توجد نتائج في النطاق الحالي.</p>
     )}
    </div>
   </div>
  </div>
 );
}

function Metric({icon:Icon,label,value,note}:{icon:typeof Users;label:string;value:string;note:string}){
 return <div className="rounded-2xl border bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-xs font-black text-gray-500"><Icon size={15}/>{label}</div><div className="mt-2 text-2xl font-black text-gray-900">{value}</div><div className="mt-1 text-[11px] font-bold text-gray-400">{note}</div></div>
}
