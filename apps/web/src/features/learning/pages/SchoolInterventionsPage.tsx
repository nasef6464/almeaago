import {Activity,CheckCircle2,Loader2,Plus,RefreshCcw,School,Target,Users} from 'lucide-react';
import {useEffect,useMemo,useRef,useState} from 'react';
import {useAuth} from '../../auth/state/AuthProvider';
import {hasPersona} from '../../auth/utils/role-guard';
import {contentClient} from '../../content/api/content-client';
import type {TaxonomyFull} from '../../content/api/content-types';
import {organizationsClient,type SchoolClass,type SchoolContext} from '../../organizations/api/organizations-client';
import {useScopedStudentPage,type TeacherRosterStudent} from '../../organizations/hooks/useScopedStudentPage';
import {ScopedRosterControls} from '../../organizations/components/ScopedRosterControls';
import {interventionEvidenceSummary} from '../utils/interventionEvidence';
import {InterventionSchedulePreview} from '../components/InterventionSchedulePreview';
import {interventionClient,type InterventionStatus,type SchoolIntervention} from '../api/learning-client';
import {pickAllowedSchoolId} from '../../content/components/adminNavActive';

const interventionStatusLabels: Record<InterventionStatus,string> = {
  active: 'قيد المتابعة',
  completed: 'مكتملة',
  cancelled: 'ملغاة',
};

function accuracy(v:number|null|undefined){return v==null?'—':`${v.toFixed(1)}%`}
function localISO(v:string){return v?new Date(v).toISOString():null}

export function SchoolInterventionsPage(){
 const {user,loading}=useAuth();
 if(loading)return <main className="p-10 text-center font-black">جاري تحميل التدخلات...</main>;
 if(!user?.id||(!hasPersona(user,'school_admin')&&!hasPersona(user,'supervisor')&&!hasPersona(user,'admin')))return <main className="p-10 text-center font-black text-rose-700">لا تملك صلاحية تدخلات المدرسة.</main>;
 return <ScopedSchoolInterventionsPage key={JSON.stringify([user.id,[...user.roles].sort()])}/>;
}
function ScopedSchoolInterventionsPage(){
  const{user,loading:authLoading,getCsrfToken}=useAuth();
  const[contexts,setContexts]=useState<SchoolContext[]>([]);
  const[schoolId,setSchoolId]=useState('');
  const[classes,setClasses]=useState<SchoolClass[]>([]);
  const[classId,setClassId]=useState('');
  const[classRequest,setClassRequest]=useState<{schoolId:string;status:'loading'|'ready'|'error';message?:string}>();
  const[classRetry,setClassRetry]=useState(0);
  const[student,setStudent]=useState<(TeacherRosterStudent&{schoolId:string;classId:string})>();
  const[taxonomy,setTaxonomy]=useState<TaxonomyFull>({paths:[],subjects:[],skills:[]});
  const[pathId,setPathId]=useState('');
  const[subjectId,setSubjectId]=useState('');
  const[skillId,setSkillId]=useState('');
  const[minimumEvidence,setMinimumEvidence]=useState(3);
  const[threshold,setThreshold]=useState('65');
  const[followUp,setFollowUp]=useState('');
  const[status,setStatus]=useState<InterventionStatus>('active');
  const[rows,setRows]=useState<SchoolIntervention[]>([]);
  const[hasMore,setHasMore]=useState(false);
  const[interventionPage,setInterventionPage]=useState(1);
  const[bootBusy,setBootBusy]=useState(true);
  const[bootError,setBootError]=useState('');
  const[bootRetry,setBootRetry]=useState(0);
  const[busy,setBusy]=useState(false);
  const[saving,setSaving]=useState(false);
  const[error,setError]=useState('');
  const[listError,setListError]=useState('');
  const[notice,setNotice]=useState('');
  const[reload,setReload]=useState(0);
  const scopeEpoch=useRef(0);
  const mounted=useRef(false),writeTicket=useRef<object|undefined>(undefined);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;writeTicket.current=undefined}},[]);
  const clearScope=()=>{++scopeEpoch.current;writeTicket.current=undefined;setRows([]);setHasMore(false);setInterventionPage(1);setBusy(true);setListError('');setError('');setNotice('');setSaving(false);setStudent(undefined)};

  const isSupervisor=hasPersona(user,'supervisor');
  const selectedContext=contexts.find(x=>x.schoolId===schoolId);
  const canManage=Boolean(
    selectedContext?.modules.includes('INTERVENTION_CENTER') && (
      selectedContext.role==='supervisor' ||
      selectedContext.permissions.includes('SCHOOL_INTERVENTIONS_MANAGE')
    )
  );

  const canSeeRoster=Boolean(hasPersona(user,'admin')||(hasPersona(user,'school_admin')?selectedContext?.permissions.includes('SCHOOL_STUDENTS_VIEW'):hasPersona(user,'supervisor')));
  const canCreate=canManage&&canSeeRoster;
  const classPending=Boolean(schoolId&&(classRequest?.schoolId!==schoolId||classRequest.status==='loading'));
  const classError=classRequest?.schoolId===schoolId&&classRequest.status==='error'?(classRequest.message||'تعذر تحميل الفصول'):'';
  const fixedClass=!classPending&&!classError?classes.find(c=>c.id===classId&&c.schoolId===schoolId):undefined;
  const listClassId=fixedClass?.id||'';
  const roster=useScopedStudentPage({actorId:canCreate?(user?.id??''):'',schoolId,classes:fixedClass?[{id:fixedClass.id,name:fixedClass.name}]:[]});
  const selected=student?.schoolId===schoolId&&student.classId===classId&&fixedClass&&canCreate?student:undefined;
  const currentSelection=useRef(selected);currentSelection.current=selected;
  const currentCanManage=useRef(canManage);currentCanManage.current=canManage;
  function beginWrite(){
    if(writeTicket.current||!canManage)return;
    const ticket={epoch:scopeEpoch.current};writeTicket.current=ticket;
    setSaving(true);setError('');setNotice('');return ticket;
  }
  const currentWrite=(ticket:{epoch:number})=>mounted.current&&scopeEpoch.current===ticket.epoch&&writeTicket.current===ticket&&currentCanManage.current;
  function finishWrite(ticket:{epoch:number}){if(writeTicket.current===ticket&&mounted.current){writeTicket.current=undefined;setSaving(false)}}

  useEffect(()=>{
    if(authLoading||!user)return;
    const c=new AbortController();setBootBusy(true);setBootError('');++scopeEpoch.current;writeTicket.current=undefined;setSaving(false);setContexts([]);setRows([]);setInterventionPage(1);setHasMore(false);setSchoolId('');setClassId('');setClasses([]);setClassRequest(undefined);setStudent(undefined);
    Promise.all([organizationsClient.contexts(c.signal),contentClient.taxonomyFull(c.signal)])
      .then(([org,tax])=>{
        if(c.signal.aborted)return;
        const allowed=org.contexts.filter(x=>x.modules.includes('INTERVENTION_CENTER')&&(x.role==='supervisor'||x.permissions.includes('SCHOOL_INTERVENTIONS_VIEW')||x.permissions.includes('SCHOOL_INTERVENTIONS_MANAGE')));
        setContexts(allowed);setTaxonomy(tax);
        if(allowed.length)setSchoolId(x=>x||pickAllowedSchoolId(new URLSearchParams(window.location.search).get('schoolId'),allowed.map(a=>a.schoolId)));
        if(tax.paths.length)setPathId(x=>x||tax.paths[0].id);
      })
      .catch(e=>{if(!c.signal.aborted)setBootError(e instanceof Error?e.message:'تعذر تحميل نطاق المدرسة')})
      .finally(()=>{if(!c.signal.aborted)setBootBusy(false)});
    return()=>c.abort();
  },[authLoading,user,bootRetry]);

  useEffect(()=>{
    if(!schoolId){setClasses([]);setClassId('');setClassRequest(undefined);return}
    const c=new AbortController();setClasses([]);setClassId('');setClassRequest({schoolId,status:'loading'});
    organizationsClient.allActiveClasses(schoolId,c.signal).then(r=>{
      if(c.signal.aborted)return;
      if(!Array.isArray(r.classes)||r.classes.some(v=>!v||v.schoolId!==schoolId||v.status!=='active'||!v.id||typeof v.name!=='string'||!v.name.trim())||new Set(r.classes.map(v=>v.id)).size!==r.classes.length)throw new Error('تعذر التحقق من فصول المدرسة.');
      setClasses(r.classes);setClassId(r.classes[0]?.id||'');setClassRequest({schoolId,status:'ready'});
    }).catch(e=>{if(!c.signal.aborted)setClassRequest({schoolId,status:'error',message:e instanceof Error?e.message:'تعذر تحميل الفصول'})});
    return()=>c.abort();
  },[schoolId,classRetry]);

  const skillNames = useMemo(() => new Map(taxonomy.skills.map(skill => [skill.id, skill.name])), [taxonomy.skills]);
  const subjects=useMemo(()=>taxonomy.subjects.filter(x=>x.pathId===pathId),[pathId,taxonomy.subjects]);
  const skills=useMemo(()=>taxonomy.skills.filter(x=>x.subjectId===subjectId),[subjectId,taxonomy.skills]);
  useEffect(()=>{if(subjectId&&!subjects.some(x=>x.id===subjectId)){setSubjectId('');setSkillId('')}},[subjectId,subjects]);
  useEffect(()=>{if(skillId&&!skills.some(x=>x.id===skillId))setSkillId('')},[skillId,skills]);

  useEffect(()=>{
    if(!schoolId||!listClassId){setRows([]);setHasMore(false);setListError('');setBusy(false);return}
    const c=new AbortController();setBusy(true);setListError('');setRows([]);setHasMore(false);
    interventionClient.staff(schoolId,listClassId,status,interventionPage,50,c.signal).then(r=>{
      if(c.signal.aborted)return;
      if(!Array.isArray(r.items)||r.page!==interventionPage||r.limit!==50||typeof r.hasMore!=='boolean'||r.items.length>50||(r.hasMore&&r.items.length!==50)||r.items.some(i=>!i||!i.id||i.schoolId!==schoolId||i.classId!==listClassId||i.status!==status)||new Set(r.items.map(i=>i.id)).size!==r.items.length)throw new Error('تعذر التحقق من قائمة التدخلات في النطاق الحالي.');
      setRows(r.items);setHasMore(r.hasMore);
    }).catch(e=>{if(!c.signal.aborted)setListError(e instanceof Error?e.message:'تعذر تحميل التدخلات')})
      .finally(()=>{if(!c.signal.aborted)setBusy(false)});
    return()=>c.abort();
  },[listClassId,isSupervisor,reload,schoolId,status,interventionPage]);

  const changeInterventionPage=(page:number)=>{
    if(busy||saving||!listClassId||page<1||page>10000||page===interventionPage)return;
    setBusy(true);setRows([]);setHasMore(false);setListError('');setInterventionPage(page);
  };

  async function create(){
    if(!canCreate||!schoolId||!classId||!selected||!pathId||!subjectId||!skillId){setError('أكمل المدرسة والفصل والطالب والمسار والمادة والمهارة.');return}
    const ticket=beginWrite();if(!ticket)return;
    const studentId=selected.id;
    let dispatched=false;
    try{
      const payload={schoolId,classId,studentId,pathId,subjectId,skillId,followUpAt:followUp?localISO(followUp):null,remediationThreshold:threshold===''?null:Number(threshold),minimumEvidence};
      const csrf=await getCsrfToken();
      if(!currentWrite(ticket)||currentSelection.current?.id!==studentId)return;
      dispatched=true;await interventionClient.create(payload,csrf);
      if(!currentWrite(ticket))return;
      setNotice('تم إنشاء التدخل وخطة علاج الطالب لمدة 14 يومًا.');setStudent(undefined);setInterventionPage(1);setStatus('active');setReload(x=>x+1);
    }catch(e){if(currentWrite(ticket)){
      const code=(e as {status?:number}|null)?.status;
      if(dispatched&&(!code||code>=500||code===408)){
        setStudent(undefined);setInterventionPage(1);setStatus('active');setReload(x=>x+1);setNotice('تعذر التأكد من حفظ التدخل. راجع القائمة قبل المحاولة مرة أخرى.');
      }else setError(e instanceof Error?e.message:'تعذر إنشاء التدخل');
    }}
    finally{finishWrite(ticket)}
  }

  async function measure(row:SchoolIntervention){
    if(row.schoolId!==schoolId||row.classId!==classId||!canManage)return;
    const ticket=beginWrite();if(!ticket)return;
    try{
      const csrf=await getCsrfToken();
      if(!currentWrite(ticket))return;
      await interventionClient.measure(row,csrf);
      if(!currentWrite(ticket))return;setReload(x=>x+1);
    }catch(e){if(currentWrite(ticket))setError(e instanceof Error?e.message:'تعذر قياس نتيجة التدخل')}
    finally{finishWrite(ticket)}
  }

  async function complete(row:SchoolIntervention){
    if(row.schoolId!==schoolId||row.classId!==classId||!canManage)return;
    const ticket=beginWrite();if(!ticket)return;
    try{
      const csrf=await getCsrfToken();
      if(!currentWrite(ticket))return;
      await interventionClient.patch(row,{status:'completed',followUpAt:row.followUpAt,remediationThreshold:row.remediationThreshold,minimumEvidence:row.minimumEvidence},csrf);
      if(currentWrite(ticket))setReload(x=>x+1);
    }catch(e){if(currentWrite(ticket))setError(e instanceof Error?e.message:'تعذر إكمال التدخل')}
    finally{finishWrite(ticket)}
  }

  if(authLoading||bootBusy)return <main className="p-10 text-center font-black">جاري تحميل التدخلات...</main>;
  if(!user||(!hasPersona(user,'school_admin')&&!hasPersona(user,'supervisor')&&!hasPersona(user,'admin')))return <main className="p-10 text-center font-black text-rose-700">لا تملك صلاحية تدخلات المدرسة.</main>;

  return <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-gray-50 px-3 py-6 sm:px-6"><div className="mx-auto max-w-6xl space-y-5">
    <header className="rounded-3xl bg-slate-950 p-5 text-white sm:p-7">
      <h1 className="flex items-center gap-2 text-2xl font-black"><Activity aria-hidden="true" className="text-amber-400" size={20}/>التدخلات والخطط العلاجية</h1>
      <p className="mt-2 text-sm leading-7 text-slate-300">أسند خطة علاجية لطالب في مهارة محددة، وتابع تقدمه بعد تنفيذها.</p>
    </header>
    {error?<div className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{error}</div>:null}{notice?<div className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">{notice}</div>:null}

    <section className="grid gap-3 rounded-2xl border bg-white p-4 md:grid-cols-3">
      <label className="space-y-1"><span className="text-xs font-black">المدرسة</span><select aria-label="المدرسة" value={schoolId} onChange={e=>{clearScope();setClasses([]);setClassId('');setClassRequest(undefined);setSchoolId(e.target.value)}} className="w-full rounded-xl border p-2.5">{contexts.map(x=><option key={x.schoolId} value={x.schoolId}>{x.schoolName}</option>)}</select></label>
      <label className="space-y-1"><span className="text-xs font-black">الفصل</span><select aria-label="الفصل" value={classId} disabled={classPending||Boolean(classError)||!schoolId||!classes.length} onChange={e=>{clearScope();setClassId(e.target.value)}} className="w-full rounded-xl border p-2.5"><option value="">اختر الفصل</option>{classes.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="space-y-1"><span className="text-xs font-black">الحالة</span><select aria-label="حالة التدخل" value={status} onChange={e=>{clearScope();setStatus(e.target.value as InterventionStatus)}} className="w-full rounded-xl border p-2.5">{Object.entries(interventionStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </section>

    {canManage&&!canCreate&&<p role="status" className="rounded-xl border p-3 font-bold">يلزم إذن عرض طلاب المدرسة لاختيار طالب وإنشاء تدخل جديد.</p>}
    {canCreate&&fixedClass?<section className="space-y-4 rounded-3xl border bg-white p-4 shadow-sm sm:p-6">
      <div className="flex items-center gap-2"><Plus size={19}/><h2 className="font-black">تدخل جديد</h2></div>
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-2 sm:col-span-2 lg:col-span-3">
          <ScopedRosterControls roster={roster} classLabel="الفصل" searchLabel="بحث عن طالب للتدخل" hideClassSelector/>
          {roster.loading&&<p role="status" className="text-sm">جارٍ تحميل الطلاب…</p>}
          {roster.error&&<p role="alert">تعذر تحميل قائمة الطلاب. <button type="button" onClick={roster.retry} className="underline">إعادة المحاولة</button></p>}
          {!roster.loading&&!roster.error&&roster.total===0&&<p role="status">لا يوجد طلاب مطابقون للبحث في الفصل.</p>}
          <label className="space-y-1 block"><span className="text-xs font-black">الطالب</span><select aria-label="الطالب" value={roster.students.some(x=>x.id===selected?.id)?selected!.id:''} disabled={saving||roster.loading||roster.error||!fixedClass} onChange={e=>{const value=roster.students.find(x=>x.id===e.target.value);setStudent(value?{...value,schoolId,classId}:undefined)}} className="w-full rounded-xl border p-2.5"><option value="">اختر الطالب</option>{roster.students.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          {selected&&<p className="flex flex-wrap items-center gap-2 rounded-lg bg-indigo-50 p-2 text-sm font-bold">الطالب المحدد: {selected.name}<button type="button" disabled={saving} className="underline" onClick={()=>setStudent(undefined)}>إزالة الاختيار</button></p>}
        </div>
        <label className="space-y-1"><span className="text-xs font-black">المسار</span><select aria-label="مسار التدخل" value={pathId} onChange={e=>{setPathId(e.target.value);setSubjectId('');setSkillId('')}} className="w-full rounded-xl border p-2.5"><option value="">اختر المسار</option>{taxonomy.paths.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="space-y-1"><span className="text-xs font-black">المادة</span><select aria-label="مادة التدخل" value={subjectId} onChange={e=>{setSubjectId(e.target.value);setSkillId('')}} className="w-full rounded-xl border p-2.5"><option value="">اختر المادة</option>{subjects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="space-y-1"><span className="text-xs font-black">المهارة</span><select aria-label="مهارة التدخل" value={skillId} onChange={e=>setSkillId(e.target.value)} className="w-full rounded-xl border p-2.5"><option value="">اختر المهارة</option>{skills.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="space-y-1"><span className="text-xs font-black">الحد العلاجي %</span><input aria-label="الحد العلاجي" type="number" min={0} max={100} value={threshold} onChange={e=>setThreshold(e.target.value)} className="w-full rounded-xl border p-2.5"/></label>
        <label className="space-y-1"><span className="text-xs font-black">أقل عدد أدلة</span><input aria-label="أقل عدد أدلة" type="number" min={1} max={100} value={minimumEvidence} onChange={e=>setMinimumEvidence(Math.max(1,Number(e.target.value)||3))} className="w-full rounded-xl border p-2.5"/></label>
        <label className="space-y-1 sm:col-span-2"><span className="text-xs font-black">موعد المتابعة</span><input aria-label="موعد المتابعة" type="datetime-local" value={followUp} onChange={e=>setFollowUp(e.target.value)} className="w-full rounded-xl border p-2.5"/></label>
      </fieldset>
      <button type="button" disabled={saving||!selected||!pathId||!subjectId||!skillId} onClick={()=>void create()} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 font-black text-slate-950 disabled:opacity-40">{saving?<Loader2 size={18} className="animate-spin"/>:<Plus size={18}/>}إنشاء خطة علاج</button>
    </section>:null}

    {canManage&&listClassId&&status==="active"&&!busy&&!listError&&<InterventionSchedulePreview key={schoolId+":"+listClassId+":"+interventionPage} interventions={rows} classes={classes} subjects={taxonomy.subjects}/>}
    <section aria-labelledby="intervention-list-heading" className="overflow-hidden rounded-2xl border bg-white">
      <div className="flex items-center justify-between gap-2 border-b p-4">
        <h2 id="intervention-list-heading" className="flex items-center gap-2 font-black">
          <School size={18} aria-hidden="true"/>التدخلات الحالية
        </h2>
        <button type="button" disabled={!listClassId||busy||saving} onClick={() => setReload(value => value + 1)} className="rounded-lg border p-2 disabled:opacity-50" aria-label="تحديث">
          <RefreshCcw size={16} aria-hidden="true"/>
        </button>
      </div>
      {bootError ? (
        <div role="alert" className="p-4 font-bold text-rose-700">{bootError} <button type="button" className="underline" onClick={()=>setBootRetry(x=>x+1)}>إعادة تحميل نطاق المدارس</button></div>
      ) : !schoolId ? (
        <p className="p-8 text-center font-bold text-gray-500">لا توجد مدارس متاحة للتدخلات في هذا الحساب.</p>
      ) : classPending ? (
        <p role="status" className="p-8 text-center font-bold text-gray-500">جارٍ تحميل الفصول…</p>
      ) : classError ? (
        <div role="alert" className="p-4 font-bold text-rose-700">{classError} <button type="button" className="underline" onClick={()=>setClassRetry(x=>x+1)}>إعادة تحميل الفصول</button></div>
      ) : !classes.length ? (
        <p className="p-8 text-center font-bold text-gray-500">لا توجد فصول نشطة في هذه المدرسة.</p>
      ) : !listClassId ? (
        <p className="p-8 text-center font-bold text-gray-500">اختر فصلًا لعرض تدخلاته.</p>
      ) : busy ? (
        <p role="status" className="p-8 text-center font-bold text-gray-500">جارٍ التحميل…</p>
      ) : listError ? (
        <p role="alert" className="p-4 font-bold text-rose-700">{listError} <button type="button" className="underline" onClick={()=>setReload(x=>x+1)}>إعادة المحاولة</button></p>
      ) : rows.length === 0 ? (
        <p className="p-8 text-center font-bold text-gray-500">{interventionPage===1?'لا توجد تدخلات في هذا النطاق.':'لا توجد تدخلات في هذه الصفحة. يمكنك الرجوع إلى الصفحة السابقة.'}</p>
      ) : <div className="divide-y">
        {rows.map(row => {
          const measuredEvidence = row.outcome;
          const evidence=interventionEvidenceSummary(row.baseline,measuredEvidence,row.minimumEvidence);
          return <article key={row.id} className="p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="break-words font-black">{skillNames.get(row.skillId) ?? 'مهارة غير متاحة في التصنيف'}</h3>
                  <span className="rounded-full bg-indigo-50 px-2 py-1 text-xs font-black text-indigo-700">
                    {interventionStatusLabels[row.status] ?? 'حالة غير معروفة'}
                  </span>
                </div>
                <p className="mt-1 font-bold">{row.studentName||'اسم الطالب غير متاح في النطاق الحالي'}</p>
                <div className="mt-2 flex flex-wrap gap-3 text-xs font-bold text-gray-500">
                  <span>دقة الإجابات قبل التدخل: {evidence.before!==null?accuracy(evidence.before):'أدلة غير كافية'} ({row.baseline.evidenceCount} أدلة)</span>
                  {row.studyPlanId && <span>خطة علاج مرتبطة</span>}
                  {row.followUpAt && <span>متابعة: {new Date(row.followUpAt).toLocaleString('ar-SA')}</span>}
                </div>
                {!measuredEvidence&&<p className="mt-2 text-xs text-slate-600">لا قياس لاحق مسجل.</p>}
                {measuredEvidence && (
                  <div className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800">
                    القياس اللاحق: {evidence.after!==null?accuracy(evidence.after):'غير كافٍ'}{' '}
                    {evidence.delta!==null
                      ? <span>· فرق وصفي {evidence.delta.toFixed(1)} نقطة (لا يثبت أثر التدخل)</span>
                      : <span>· فرق الأداء غير متاح لعدم كفاية أحد القياسين</span>}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {canManage&&<button type="button" disabled={saving} onClick={() => void measure(row)} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-black">
                  <Target size={15} aria-hidden="true"/>قياس النتيجة
                </button>}
                {row.status === 'active' && canManage && (
                  <button type="button" disabled={saving} onClick={() => void complete(row)} className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-black text-emerald-800">
                    <CheckCircle2 size={15} aria-hidden="true"/>إكمال
                  </button>
                )}
              </div>
            </div>
          </article>;
        })}
      </div>}
      {listClassId&&<div className="flex flex-wrap items-center justify-between gap-3 border-t p-3 text-sm">
        <button type="button" aria-label="الصفحة السابقة للتدخلات" disabled={interventionPage<=1||busy||saving} onClick={()=>changeInterventionPage(interventionPage-1)} className="rounded-lg border px-3 py-2 disabled:opacity-50">السابق</button>
        <span className="font-bold">صفحة {interventionPage} · حتى 50 تدخلًا</span>
        <button type="button" aria-label="الصفحة التالية للتدخلات" disabled={!hasMore||interventionPage>=10000||busy||saving} onClick={()=>changeInterventionPage(interventionPage+1)} className="rounded-lg border px-3 py-2 disabled:opacity-50">التالي</button>
      </div>}
    </section>
  </div></main>;
}
