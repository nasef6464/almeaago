import {Activity,CheckCircle2,Loader2,Plus,RefreshCcw,School,Target,Users} from 'lucide-react';
import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {useAuth} from '../../auth/state/AuthProvider';
import {contentClient} from '../../content/api/content-client';
import type {TaxonomyFull} from '../../content/api/content-types';
import {organizationsClient,type RosterMember,type SchoolClass,type SchoolContext} from '../../organizations/api/organizations-client';
import {interventionClient,type InterventionOutcome,type InterventionPreview,type StaffInterventionStatus,type SchoolIntervention} from '../api/learning-client';

const interventionStatusLabels: Record<StaffInterventionStatus,string> = {
  active: 'قيد المتابعة',
  draft: 'مسودة',
  completed: 'مكتملة',
  cancelled: 'ملغاة',
};

function accuracy(v:number|null|undefined){return v==null?'—':`${v.toFixed(1)}%`}
function localISO(v:string){return v?new Date(v).toISOString():null}

function localDateTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function SchoolInterventionsPage(){
  const{user,loading:authLoading,getCsrfToken}=useAuth();
  const[contexts,setContexts]=useState<SchoolContext[]>([]);
  const[schoolId,setSchoolId]=useState('');
  const [classList, setClassList] = useState<{scope: string; items: SchoolClass[]}>();
  const[classId,setClassId]=useState('');
  const [roster, setRoster] = useState<{scope: string; items: RosterMember[]}>();
  const[studentId,setStudentId]=useState('');
  const classScope = JSON.stringify([user?.id, schoolId]);
  const rosterScope = JSON.stringify([user?.id, schoolId, classId]);
  const classes = classList?.scope === classScope ? classList.items : [];
  const students = roster?.scope === rosterScope ? roster.items : [];
  const[taxonomy,setTaxonomy]=useState<TaxonomyFull>({paths:[],subjects:[],skills:[]});
  const[pathId,setPathId]=useState('');
  const[subjectId,setSubjectId]=useState('');
  const[skillId,setSkillId]=useState('');
  const[minimumEvidence,setMinimumEvidence]=useState(3);
  const[threshold,setThreshold]=useState('65');
  const[followUp,setFollowUp]=useState('');
  const[status,setStatus]=useState<StaffInterventionStatus>('active');
  const[rows,setRows]=useState<SchoolIntervention[]>([]);
  const [loadedListScope, setLoadedListScope] = useState('');
  const listScope = JSON.stringify([user?.id, schoolId, classId, status]);
  const[hasMore,setHasMore]=useState(false);
  const[outcomes,setOutcomes]=useState<Record<string,InterventionOutcome>>({});
  const[busy,setBusy]=useState(true);
  const[saving,setSaving]=useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<{key: string; settings: InterventionPreview}>();
  const [draftAction, setDraftAction] = useState<{row: SchoolIntervention; mode: 'edit' | 'discard'}>();
  const [closeReview, setCloseReview] = useState<{id: string; updatedAt: string}>();
  const [closeError, setCloseError] = useState('');
  const previewKey = JSON.stringify([user?.id, schoolId, classId, studentId, pathId, subjectId, skillId, followUp, threshold, minimumEvidence]);
  const currentPreview = preview?.key === previewKey ? preview.settings : undefined;
  const[error,setError]=useState('');
  const[notice,setNotice]=useState('');
  const[reload,setReload]=useState(0);

  const isSupervisor=Boolean(user?.roles.includes('supervisor'));
  const selectedContext=contexts.find(x=>x.schoolId===schoolId);
  const canManage=Boolean(
    selectedContext && (
      selectedContext.role==='supervisor' ||
      selectedContext.permissions.includes('SCHOOL_INTERVENTIONS_MANAGE')
    )
  );

  useEffect(()=>{
    if(authLoading||!user)return;
    const c=new AbortController();setBusy(true);
    Promise.all([organizationsClient.contexts(c.signal),contentClient.taxonomyFull(c.signal)])
      .then(([org,tax])=>{
        const allowed=org.contexts.filter(x=>x.role==='supervisor'||x.permissions.includes('SCHOOL_INTERVENTIONS_VIEW')||x.permissions.includes('SCHOOL_INTERVENTIONS_MANAGE'));
        setContexts(allowed);setTaxonomy(tax);
        if(allowed.length)setSchoolId(x=>x||allowed[0].schoolId);
        if(tax.paths.length)setPathId(x=>x||tax.paths[0].id);
      })
      .catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل نطاق المدرسة')})
      .finally(()=>{if(!c.signal.aborted)setBusy(false)});
    return()=>c.abort();
  },[authLoading,user]);

  useEffect(()=>{
    setClassList(undefined);
    if(!user?.id||!schoolId){setClassId('');return}
    const c=new AbortController();
    organizationsClient.classes(schoolId,c.signal).then(r=>{
      if(c.signal.aborted)return;
      setClassList({scope: classScope, items: r.classes});setClassId(x=>r.classes.some(v=>v.id===x)?x:(r.classes[0]?.id||''));
    }).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل الفصول')});
    return()=>c.abort();
  },[classScope,schoolId,user?.id]);

  useEffect(()=>{
    setRoster(undefined);
    if(!user?.id||!schoolId||!classId){setStudentId('');return}
    const c=new AbortController();
    organizationsClient.students(schoolId,classId,c.signal).then(r=>{
      if(c.signal.aborted)return;
      setRoster({scope: rosterScope, items: r.members});setStudentId(x=>r.members.some(v=>v.userId===x)?x:(r.members[0]?.userId||''));
    }).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل طلاب الفصل')});
    return()=>c.abort();
  },[classId,rosterScope,schoolId,user?.id]);

  const skillNames = useMemo(() => new Map(taxonomy.skills.map(skill => [skill.id, skill.name])), [taxonomy.skills]);
  const subjects=useMemo(()=>taxonomy.subjects.filter(x=>x.pathId===pathId),[pathId,taxonomy.subjects]);
  const skills=useMemo(()=>taxonomy.skills.filter(x=>x.subjectId===subjectId),[subjectId,taxonomy.skills]);
  useEffect(()=>{if(subjectId&&!subjects.some(x=>x.id===subjectId)){setSubjectId('');setSkillId('')}},[subjectId,subjects]);
  useEffect(()=>{if(skillId&&!skills.some(x=>x.id===skillId))setSkillId('')},[skillId,skills]);

  useEffect(()=>{
    setLoadedListScope('');
    if(!user?.id||!schoolId||!classId){setRows([]);setHasMore(false);return}
    const c=new AbortController();setBusy(true);setError('');
    interventionClient.staff(schoolId,classId,status,1,50,c.signal).then(r=>{
      if(c.signal.aborted)return;
      setRows(r.items);setHasMore(r.hasMore);setLoadedListScope(listScope);
    })
      .catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل التدخلات')})
      .finally(()=>{if(!c.signal.aborted)setBusy(false)});
    return()=>c.abort();
  },[classId,isSupervisor,listScope,reload,schoolId,status,user?.id]);

  useEffect(() => {
    setDraftAction(undefined);
    setCloseReview(undefined);
    setCloseError('');
    setOutcomes({});
  }, [listScope]);

  async function submitSettings(mode: 'preview' | 'draft' | 'create') {
    if (!canManage || !classes.some(item => item.id === classId) ||
      !students.some(item => item.userId === studentId) || !pathId || !subjectId || !skillId) {
      setError('أكمل المدرسة والفصل والطالب والمسار والمادة والمهارة.');
      return;
    }
    const setPending = mode === 'preview' ? setPreviewing : setSaving;
    setPending(true);
    setError('');
    setNotice('');
    setPreview(undefined);
    try {
      const csrf = await getCsrfToken();
      const input = {
        schoolId, classId, studentId, pathId, subjectId, skillId,
        followUpAt: localISO(followUp),
        remediationThreshold: threshold === '' ? null : Number(threshold),
        minimumEvidence,
      };
      if (mode === 'preview') {
        const result = await interventionClient.preview(input, csrf);
        setPreview({key: previewKey, settings: result.preview});
        return;
      }
      if (mode === 'draft') {
        await interventionClient.saveDraft(input, csrf);
        setStatus('draft');
        setNotice('حُفظت المسودة. ستظهر خطة العلاج للطالب بعد اعتمادها.');
        setReload(value => value + 1);
        return;
      }
      await interventionClient.create(input, csrf);
      setNotice('تم إنشاء التدخل وخطة علاج الطالب لمدة 14 يومًا.');
      setReload(value => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : mode === 'preview' ? 'تعذر معاينة إعدادات الخطة' : 'تعذر إنشاء التدخل');
    } finally {
      setPending(false);
    }
  }

  async function activateDraft(row: SchoolIntervention, studentName: string) {
    if (!canManage || !studentName || row.schoolId !== schoolId || row.classId !== classId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      await interventionClient.activateDraft(row, csrf);
      setStatus('active');
      setNotice('اعتمدت خطة العلاج وأُسندت إلى الطالب.');
      setReload(value => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'تعذر اعتماد المسودة');
      setReload(value => value + 1);
    } finally {
      setSaving(false);
    }
  }

  async function manageDraft(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!draftAction || !canManage) return;
    const {row, mode} = draftAction;
    if (row.schoolId !== schoolId || row.classId !== classId) return;
    const fields = event ? new FormData(event.currentTarget) : undefined;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      if (mode === 'edit' && fields) {
        const threshold = String(fields.get('draftThreshold') ?? '');
        const followUp = String(fields.get('draftFollowUp') ?? '');
        await interventionClient.updateDraft(row, {
          followUpAt: followUp === localDateTime(row.followUpAt) ? row.followUpAt : localISO(followUp),
          remediationThreshold: threshold === '' ? null : Number(threshold),
          minimumEvidence: Number(fields.get('draftMinimumEvidence')),
        }, csrf);
        setNotice('حُفظت تعديلات المسودة.');
      }
      if (mode === 'discard') {
        await interventionClient.discardDraft(row, csrf);
        setNotice('أُلغيت المسودة.');
      }
      setDraftAction(undefined);
      setReload(value => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'تعذر حفظ الإجراء على المسودة');
    } finally {
      setSaving(false);
    }
  }

  async function measure(row:SchoolIntervention){
    setSaving(true);setError('');
    try{
      const csrf=await getCsrfToken();
      const r=await interventionClient.measure(row,csrf);
      if (!row.activatedAt) setOutcomes(x=>({...x,[row.id]:r.outcome}));
      setReload(x=>x+1);
    }catch(e){setError(e instanceof Error?e.message:'تعذر قياس نتيجة التدخل')}
    finally{setSaving(false)}
  }

  async function complete(row:SchoolIntervention){
    setSaving(true);setError('');
    try{
      const csrf=await getCsrfToken();
      await interventionClient.patch(row,{status:'completed',followUpAt:row.followUpAt,remediationThreshold:row.remediationThreshold,minimumEvidence:row.minimumEvidence},csrf);
      setReload(x=>x+1);
    }catch(e){setError(e instanceof Error?e.message:'تعذر إكمال التدخل')}
    finally{setSaving(false)}
  }

  async function closeApproved(row: SchoolIntervention) {
    setSaving(true);
    setError('');
    setNotice('');
    setCloseError('');
    try {
      await interventionClient.closeApproved(row, await getCsrfToken());
      setCloseReview(undefined);
      setStatus('completed');
      setNotice('اعتمد إغلاق المتابعة المدرسية.');
      setReload(value => value + 1);
    } catch {
      setCloseReview(undefined);
      setCloseError('تعذر اعتماد الإغلاق. راجع بيانات المتابعة بعد التحديث ثم أعد المحاولة.');
      setReload(value => value + 1);
    } finally {
      setSaving(false);
    }
  }

  if(authLoading||busy&&contexts.length===0)return <main className="p-10 text-center font-black">جاري تحميل التدخلات...</main>;
  if(!user||(!user.roles.includes('school_admin')&&!user.roles.includes('supervisor')&&!user.roles.includes('admin')))return <main className="p-10 text-center font-black text-rose-700">لا تملك صلاحية تدخلات المدرسة.</main>;

  return <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-gray-50 px-3 py-6 sm:px-6"><div className="mx-auto max-w-6xl space-y-5">
    <header className="rounded-3xl bg-slate-950 p-5 text-white sm:p-7">
      <h1 className="flex items-center gap-2 text-2xl font-black"><Activity aria-hidden="true" className="text-amber-400" size={20}/>التدخلات والخطط العلاجية</h1>
      <p className="mt-2 text-sm leading-7 text-slate-300">أسند خطة علاجية لطالب في مهارة محددة، وتابع تقدمه بعد تنفيذها.</p>
    </header>
    {error?<div className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{error}</div>:null}{notice?<div className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">{notice}</div>:null}
    {closeError && <div role="alert" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{closeError}</div>}

    <section className="grid gap-3 rounded-2xl border bg-white p-4 md:grid-cols-3">
      <label className="space-y-1"><span className="text-xs font-black">المدرسة</span><select aria-label="المدرسة" value={schoolId} onChange={e=>setSchoolId(e.target.value)} className="w-full rounded-xl border p-2.5">{contexts.map(x=><option key={x.schoolId} value={x.schoolId}>{x.schoolName}</option>)}</select></label>
      <label className="space-y-1"><span className="text-xs font-black">الفصل</span><select aria-label="الفصل" value={classId} onChange={e=>setClassId(e.target.value)} className="w-full rounded-xl border p-2.5"><option value="">اختر الفصل</option>{classes.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="space-y-1"><span className="text-xs font-black">الحالة</span><select aria-label="حالة التدخل" value={status} onChange={e=>setStatus(e.target.value as StaffInterventionStatus)} className="w-full rounded-xl border p-2.5">{Object.entries(interventionStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </section>

    {canManage?<section className="space-y-4 rounded-3xl border bg-white p-4 shadow-sm sm:p-6">
      <div className="flex items-center gap-2"><Plus size={19}/><h2 className="font-black">تدخل جديد</h2></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-1"><span className="text-xs font-black">الطالب</span><select aria-label="الطالب" value={studentId} onChange={e=>setStudentId(e.target.value)} className="w-full rounded-xl border p-2.5"><option value="">اختر الطالب</option>{students.map(x=><option key={x.userId} value={x.userId}>{x.name}</option>)}</select></label>
        <label className="space-y-1"><span className="text-xs font-black">المسار</span><select aria-label="مسار التدخل" value={pathId} onChange={e=>{setPathId(e.target.value);setSubjectId('');setSkillId('')}} className="w-full rounded-xl border p-2.5"><option value="">اختر المسار</option>{taxonomy.paths.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="space-y-1"><span className="text-xs font-black">المادة</span><select aria-label="مادة التدخل" value={subjectId} onChange={e=>{setSubjectId(e.target.value);setSkillId('')}} className="w-full rounded-xl border p-2.5"><option value="">اختر المادة</option>{subjects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="space-y-1"><span className="text-xs font-black">المهارة</span><select aria-label="مهارة التدخل" value={skillId} onChange={e=>setSkillId(e.target.value)} className="w-full rounded-xl border p-2.5"><option value="">اختر المهارة</option>{skills.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="space-y-1"><span className="text-xs font-black">الحد العلاجي %</span><input aria-label="الحد العلاجي" type="number" min={0} max={100} value={threshold} onChange={e=>setThreshold(e.target.value)} className="w-full rounded-xl border p-2.5"/></label>
        <label className="space-y-1"><span className="text-xs font-black">أقل عدد أدلة</span><input aria-label="أقل عدد أدلة" type="number" min={1} max={100} value={minimumEvidence} onChange={e=>setMinimumEvidence(Math.max(1,Number(e.target.value)||3))} className="w-full rounded-xl border p-2.5"/></label>
        <label className="space-y-1 sm:col-span-2"><span className="text-xs font-black">موعد المتابعة</span><input aria-label="موعد المتابعة" type="datetime-local" value={followUp} onChange={e=>setFollowUp(e.target.value)} className="w-full rounded-xl border p-2.5"/></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={saving || previewing} onClick={() => void submitSettings('preview')} className="rounded-xl border px-5 py-2.5 font-black disabled:opacity-40">
          {previewing ? 'جارٍ التحقق…' : 'معاينة إعدادات الخطة'}
        </button>
        <button type="button" disabled={saving || previewing} onClick={() => void submitSettings('draft')} className="rounded-xl border px-5 py-2.5 font-black disabled:opacity-40">
          حفظ مسودة
        </button>
        <button type="button" disabled={saving || previewing} onClick={() => void submitSettings('create')} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 font-black text-slate-950 disabled:opacity-40">
          {saving ? <Loader2 size={18} className="animate-spin"/> : <Plus size={18}/>}
          إنشاء خطة علاج
        </button>
      </div>
      {currentPreview && <section aria-label="إعدادات الخطة المقترحة" className="rounded-xl border bg-slate-50 p-3 text-sm leading-7">
        <p>المدة من <bdi>{currentPreview.startDate}</bdi> إلى <bdi>{currentPreview.endDate}</bdi>.</p>
        <p>{currentPreview.dailyMinutes} دقيقة يوميًا عند <bdi>{currentPreview.preferredStartTime}</bdi>.</p>
        <p>الحد الأدنى للأدلة {currentPreview.minimumEvidence}.</p>
      </section>}
    </section>:null}

    <section aria-labelledby="intervention-list-heading" className="overflow-hidden rounded-2xl border bg-white">
      <div className="flex items-center justify-between gap-2 border-b p-4">
        <h2 id="intervention-list-heading" className="flex items-center gap-2 font-black">
          <School size={18} aria-hidden="true"/>التدخلات الحالية
        </h2>
        <button type="button" onClick={() => setReload(value => value + 1)} className="rounded-lg border p-2" aria-label="تحديث">
          <RefreshCcw size={16} aria-hidden="true"/>
        </button>
      </div>
      {loadedListScope === listScope && hasMore && <p className="bg-amber-50 p-3 text-xs font-bold text-amber-800">تُعرض أول 50 نتيجة. اختر فصلًا أو حالة لعرض النتائج المطابقة.</p>}
      {busy ? (
        <p role="status" className="p-8 text-center font-bold text-gray-500">جارٍ التحميل…</p>
      ) : loadedListScope !== listScope && error ? (
        <p className="p-8 text-center font-bold text-gray-500">تعذر عرض التدخلات في هذا النطاق.</p>
      ) : loadedListScope !== listScope || rows.length === 0 ? (
        <p className="p-8 text-center font-bold text-gray-500">لا توجد تدخلات في هذا النطاق.</p>
      ) : <div className="divide-y">
        {rows.map(row => {
          const outcome = outcomes[row.id];
          const studentName = row.studentName || students.find(student => student.userId === row.studentId)?.name || '';
          const measuredEvidence = outcome?.intervention.outcome ?? row.outcome;
          const schoolBaseline = outcome?.intervention.baseline ?? row.baseline;
          const schoolComparison = outcome?.intervention.schoolComparison ?? row.schoolComparison;
          const manageDraftRow = row.status === 'draft' && canManage && row.schoolId === schoolId && row.classId === classId;
          const canRecheck = row.activatedAt && canManage && row.status === 'active' &&
            row.schoolId === schoolId && row.classId === classId;
          const canReviewClose = canRecheck && schoolComparison?.confidence === 'measured';
          const confirmingClose = canReviewClose && closeReview?.id === row.id && closeReview.updatedAt === row.updatedAt;
          const draftMode = manageDraftRow && draftAction?.row.id === row.id ? draftAction.mode : undefined;
          return <article key={row.id} className="p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="break-words font-black">{skillNames.get(row.skillId) ?? 'مهارة غير متاحة في التصنيف'}</h3>
                  <span className="rounded-full bg-indigo-50 px-2 py-1 text-xs font-black text-indigo-700">
                    {row.activatedAt && row.status === 'completed' ? 'أُغلقت المتابعة' : interventionStatusLabels[row.status] ?? 'حالة غير معروفة'}
                  </span>
                </div>
                {(row.status === 'draft' || row.activatedAt) && (
                  <p className="mt-2 text-sm font-semibold">
                    {studentName ? <>الطالب <bdi>{studentName}</bdi> · مرجع <bdi>{row.studentId.slice(-8)}</bdi></> : 'تعذر تحديد الطالب'}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-3 text-xs font-bold text-gray-500">
                  {row.status !== 'draft' && !row.activatedAt && <span>دقة الإجابات قبل التدخل: {accuracy(row.baseline.accuracy)} ({row.baseline.evidenceCount} أدلة)</span>}
                  {row.studyPlanId && <span>خطة علاج مرتبطة</span>}
                  {row.activatedAt && !schoolComparison && <span>لا توجد مقارنة محفوظة لنتائج اختبار المدرسة.</span>}
                  {row.followUpAt && <span>متابعة: {new Date(row.followUpAt).toLocaleString('ar-SA')}</span>}
                </div>
                {row.activatedAt && schoolComparison && measuredEvidence && (
                  <div className="mt-2 rounded-xl bg-slate-50 p-3 text-sm leading-7">
                    <p>قبل الإسناد {accuracy(schoolBaseline.accuracy)} · {schoolBaseline.evidenceCount} إجابات مؤهلة</p>
                    <p>بعد الإسناد {accuracy(measuredEvidence.accuracy)} · {measuredEvidence.evidenceCount} إجابات مؤهلة</p>
                    {schoolComparison.confidence === 'measured' && schoolComparison.delta != null
                      ? <p>فرق الدقة <bdi>{schoolComparison.delta.toFixed(1)}</bdi> نقطة مئوية</p>
                      : <p>المقارنة تحتاج إلى {row.minimumEvidence} إجابات مؤهلة على الأقل في كل فترة.</p>}
                  </div>
                )}
                {!row.activatedAt && (outcome || measuredEvidence) && (
                  <div className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800">
                    النتيجة: {accuracy(measuredEvidence?.accuracy)}{' '}
                    {outcome?.confidence === 'measured' && outcome.delta != null
                      ? <span>· التحسن {outcome.delta.toFixed(1)} نقطة</span>
                      : <span>· الأدلة غير كافية للحكم</span>}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {manageDraftRow && !draftMode && <>
                  <button type="button" disabled={saving || !studentName} onClick={() => void activateDraft(row, studentName)} className="rounded-xl border px-3 py-2 text-sm font-black">اعتماد المسودة وإسنادها</button>
                  <button type="button" disabled={saving} onClick={() => setDraftAction({row, mode: 'edit'})} className="rounded-xl border px-3 py-2 text-sm font-black">تعديل المسودة</button>
                  <button type="button" disabled={saving} onClick={() => setDraftAction({row, mode: 'discard'})} className="rounded-xl border px-3 py-2 text-sm font-black text-rose-700">إلغاء المسودة</button>
                </>}
                {row.status !== 'draft' && !row.activatedAt && <button type="button" disabled={saving} onClick={() => void measure(row)} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-black">
                  <Target size={15} aria-hidden="true"/>قياس النتيجة
                </button>}
                {canRecheck && <button type="button" disabled={saving} onClick={() => void measure(row)} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-black">
                  <Target size={15} aria-hidden="true"/>مقارنة نتائج المدرسة
                </button>}
                {canReviewClose && !confirmingClose && <button type="button" disabled={saving}
                  onClick={() => {setCloseError('');setCloseReview({id: row.id, updatedAt: row.updatedAt});}}
                  className="rounded-xl border px-3 py-2 text-sm font-black">مراجعة إغلاق المتابعة</button>}
                {row.status === 'active' && canManage && !row.activatedAt && (
                  <button type="button" disabled={saving} onClick={() => void complete(row)} className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-black text-emerald-800">
                    <CheckCircle2 size={15} aria-hidden="true"/>إكمال
                  </button>
                )}
              </div>
            </div>
            {confirmingClose && (
              <section aria-label="تأكيد إغلاق المتابعة" className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-sm">تعتمد المدرسة إغلاق هذه المتابعة على المقارنة المحفوظة. تظل خطة المذاكرة مسندة للطالب.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={saving} onClick={() => void closeApproved(row)}
                    className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-bold text-white">اعتماد إغلاق المتابعة</button>
                  <button type="button" disabled={saving} onClick={() => setCloseReview(undefined)}
                    className="rounded-lg border px-3 py-2 text-sm font-bold">رجوع</button>
                </div>
              </section>
            )}
            {draftMode === 'edit' && (
              <form aria-label="إعدادات المسودة" className="mt-3 space-y-3 rounded-xl border p-3" onSubmit={event => void manageDraft(event)}>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-sm font-bold">موعد المتابعة
                    <input name="draftFollowUp" type="datetime-local" defaultValue={localDateTime(row.followUpAt)} className="block w-full min-w-0 rounded-lg border p-2"/>
                  </label>
                  <label className="text-sm font-bold">الحد العلاجي %
                    <input name="draftThreshold" type="number" min={0} max={100} step="any" defaultValue={row.remediationThreshold ?? ''} className="block w-full min-w-0 rounded-lg border p-2"/>
                  </label>
                  <label className="text-sm font-bold">الحد الأدنى للأدلة
                    <input name="draftMinimumEvidence" type="number" min={1} max={100} required defaultValue={row.minimumEvidence} className="block w-full min-w-0 rounded-lg border p-2"/>
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white">حفظ التعديلات</button>
                  <button type="button" disabled={saving} onClick={() => setDraftAction(undefined)} className="rounded-lg border px-3 py-2 text-sm font-bold">رجوع</button>
                </div>
              </form>
            )}
            {draftMode === 'discard' && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 p-3">
                <p className="w-full text-sm font-bold">إلغاء هذه المسودة يحذف إعداداتها المحفوظة.</p>
                <button type="button" disabled={saving} onClick={() => void manageDraft()} className="rounded-lg bg-rose-700 px-3 py-2 text-sm font-bold text-white">تأكيد إلغاء المسودة</button>
                <button type="button" disabled={saving} onClick={() => setDraftAction(undefined)} className="rounded-lg border px-3 py-2 text-sm font-bold">رجوع</button>
              </div>
            )}
          </article>;
        })}
      </div>}
    </section>
  </div></main>;
}
