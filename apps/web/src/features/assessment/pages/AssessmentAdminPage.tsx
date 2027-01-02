import {CheckCircle2,ChevronLeft,ChevronRight,ClipboardList,MapPinned,Plus,QrCode,RadioTower,RefreshCcw,Search,Trash2} from 'lucide-react';
import {useEffect,useMemo,useState} from 'react';
import {Link,useLocation,useSearchParams} from 'react-router-dom';
import {useAuth} from '../../auth/state/AuthProvider';
import {contentClient} from '../../content/api/content-client';
import type {TaxonomyCore} from '../../content/api/content-types';
import {assessmentClient} from '../api/assessment-client';
import type {AssessmentSummary,AssessmentWorkflowStatus} from '../api/assessment-types';
import {parseBankDraftCommand, type BankDraftCommand} from '../bankDraftCommand';
import {assessmentReadinessIssue} from '../assessmentReadiness';
import {parseListParams} from '../../../shared/listParams';
import {AssessmentEditorPanel} from '../components/AssessmentEditorPanel';
import {AssessmentPlacementPanel} from '../components/AssessmentPlacementPanel';
import {AssessmentSessionPanel} from '../components/AssessmentSessionPanel';
import {useConfirmDialog} from '../../../shared/components/ConfirmDialog';
const labels:Record<AssessmentWorkflowStatus,string>={draft:'مسودة',pending_review:'بانتظار المراجعة',approved:'معتمد',rejected:'مرفوض',archived:'مؤرشف'};
export function AssessmentAdminPage(){
  const [params]=useSearchParams();
  // A query-only navigation from another subject's cards must discard the old
  // authoring/list state. Clearing editAssessment after a save keeps placements open.
  const scopeKey=JSON.stringify(['pathId','subjectId','kind','mockCategory'].map(key=>params.get(key)||''));
  return <AssessmentAdminPageContent key={scopeKey}/>;
}
function AssessmentAdminPageContent(){
  const [searchParams,setSearchParams] = useSearchParams();
  const location=useLocation();
  const isBarcodeTab = searchParams.get('tab') === 'barcode';
  const {user,loading:authLoading,getCsrfToken}=useAuth();
  const admin = Boolean(user?.role === 'admin' || user?.roles?.includes('admin'));
  const teacher = Boolean(user?.role === 'teacher' || user?.roles?.includes('teacher'));
  const [taxonomy,setTaxonomy]=useState<TaxonomyCore>({paths:[],subjects:[]});
  const[pathId,setPathId]=useState(()=>searchParams.get('pathId')||'');
  const[subjectId,setSubjectId]=useState(()=>searchParams.get('subjectId')||'');
  const[status,setStatus]=useState<AssessmentWorkflowStatus|''>('');
  const[kind,setKind]=useState<'normal'|'mock'|''>(()=>searchParams.get('kind')==='mock'?'mock':searchParams.get('kind')==='normal'?'normal':'');
  const[search,setSearch]=useState(()=>parseListParams(searchParams).q);
  const[debounced,setDebounced]=useState('');
  const[page,setPage]=useState(()=>parseListParams(searchParams).page);
  const[rows,setRows]=useState<AssessmentSummary[]>([]);
  const[hasMore,setHasMore]=useState(false);
  const[busy,setBusy]=useState(false);
  const[error,setError]=useState('');
  const mockCategory=kind==='mock'&&searchParams.get('mockCategory')==='specialized'?'specialized':undefined;
  const subjectMockLaunch=searchParams.get('subjectMock')==='1'&&Boolean(searchParams.get('pathId')&&searchParams.get('subjectId'));
  const[editing,setEditing]=useState<string|null>(()=>searchParams.get('editAssessment')??(subjectMockLaunch?'':null));
  const clearEdit=()=>setSearchParams(prev=>{const q=new URLSearchParams(prev);q.delete('editAssessment');q.delete('subjectMock');return q;});
  const[draftRequest,setDraftRequest]=useState<BankDraftCommand>();
  const[placing,setPlacing]=useState<AssessmentSummary|null>(null);
  const[sessioning,setSessioning]=useState<AssessmentSummary|null>(null);
  const requestedEdit=searchParams.get('editAssessment')??(subjectMockLaunch?'':null);
  const [previousRequestedEdit,setPreviousRequestedEdit]=useState(requestedEdit);
  if(requestedEdit!==previousRequestedEdit){
    setPreviousRequestedEdit(requestedEdit);
    if(requestedEdit!==null){setEditing(requestedEdit);setDraftRequest(undefined);setPlacing(null);setSessioning(null);}
  }
  const[reload,setReload]=useState(0);
  const[selectedIds,setSelectedIds]=useState<string[]>([]);
  const[bulkDeleting,setBulkDeleting]=useState(false);
  const[notice,setNotice]=useState('');
  const{askConfirm,confirmDialog}=useConfirmDialog();
  const toggleSelected=(id:string)=>setSelectedIds(cur=>cur.includes(id)?cur.filter(x=>x!==id):[...cur,id]);
  async function deleteSingle(item:AssessmentSummary){
    if(!(await askConfirm({title:'تأكيد حذف الاختبار',description:`هل أنت متأكد من حذف الاختبار «${item.title}» نهائيًا؟ لن يُحذف إذا كان مرتبطًا بمحاولات أو تعيينات نشطة.`,confirmLabel:'حذف نهائي'})))return;
    setError('');setNotice('');
    try{
      await assessmentClient.deleteAssessment(item.id,await getCsrfToken());
      setSelectedIds(cur=>cur.filter(id=>id!==item.id));
      setNotice(`تم حذف الاختبار «${item.title}» بنجاح.`);
      setReload(x=>x+1);
    }catch(e){
      setError(e instanceof Error?e.message:'تعذر حذف الاختبار');
    }
  }
  async function bulkDeleteSelected(){
    if(selectedIds.length===0||bulkDeleting)return;
    if(!(await askConfirm({title:'تأكيد حذف الاختبارات المحددة',description:`هل أنت متأكد من حذف ${selectedIds.length} اختبار محدد نهائيًا؟ الاختبارات المرتبطة بمحاولات أو تعيينات نشطة لن تُحذف.`,confirmLabel:'حذف نهائي'})))return;
    setBulkDeleting(true);setError('');setNotice('');
    try{
      const res=await assessmentClient.bulkDelete(selectedIds,await getCsrfToken());
      setSelectedIds([]);
      if(res.blocked.length>0){
        setNotice(`تم حذف ${res.deletedIds.length} اختبار، وتعذر حذف ${res.blocked.length} لوجود ارتباطات نشطة.`);
      }else{
        setNotice(`تم حذف ${res.deletedIds.length} اختبار بنجاح.`);
      }
      setReload(x=>x+1);
    }catch(e){
      setError(e instanceof Error?e.message:'تعذر تنفيذ الحذف الجماعي');
    }finally{
      setBulkDeleting(false);
    }
  }
useEffect(()=>{
  const raw=location.state?.bankDraftCommand;
  const command=admin && typeof raw==='string' ? parseBankDraftCommand(raw) : null;
  if(command){setDraftRequest(command);setPlacing(null);setSessioning(null);setEditing('');}
},[location.key,location.state,admin]);
useEffect(()=>{const c=new AbortController();contentClient.taxonomyCore(c.signal).then(setTaxonomy).catch(()=>{});return()=>c.abort()},[]);
useEffect(()=>{const t=window.setTimeout(()=>{setDebounced(search.trim());setPage(1)},280);return()=>window.clearTimeout(t)},[search]);
const subjects=useMemo(()=>taxonomy.subjects.filter(s=>!pathId||s.pathId===pathId),[taxonomy,pathId]);useEffect(()=>{if(taxonomy.paths.length>0&&subjectId&&!subjects.some(s=>s.id===subjectId))setSubjectId('')},[subjects,subjectId]);
const waiting=teacher&&!admin&&(!pathId||!subjectId);
useEffect(()=>{if(authLoading||!user||(!admin&&!teacher)||waiting){setRows([]);return}const c=new AbortController();setBusy(true);setRows([]);setSelectedIds([]);setError('');assessmentClient.list({page,limit:50,pathId,subjectId,workflowStatus:status,kind,mockCategory,search:debounced},c.signal).then(r=>{if(!c.signal.aborted){setRows(r?.items||[]);setHasMore(Boolean(r?.hasMore))}}).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل الاختبارات')}).finally(()=>{if(!c.signal.aborted)setBusy(false)});return()=>c.abort()},[admin,authLoading,debounced,kind,mockCategory,page,pathId,reload,status,subjectId,teacher,user,waiting]);
if(authLoading)return <main className="p-10 text-center font-black">جاري التحقق من الجلسة...</main>;if(!user||(!admin&&!teacher))return <main className="p-10 text-center font-black text-rose-700">هذه الشاشة متاحة للإدارة والمعلمين المخولين فقط.</main>;
if(sessioning)return <AssessmentSessionPanel assessment={sessioning} getCsrfToken={getCsrfToken} onBack={()=>setSessioning(null)}/>;
if(placing)return <AssessmentPlacementPanel assessment={placing} getCsrfToken={getCsrfToken} onBack={()=>{setPlacing(null);setReload(x=>x+1)}}/>;
if(editing!==null)return <AssessmentEditorPanel key={draftRequest?location.key:editing} bankDraftCommand={admin&&!editing?draftRequest:undefined} assessmentId={editing||undefined} taxonomy={taxonomy} initialPathId={pathId} initialSubjectId={subjectId} initialSubjectMock={subjectMockLaunch&&!editing} isAdmin={admin} lockScope={(teacher&&!admin)||(subjectMockLaunch&&!editing)} getCsrfToken={getCsrfToken} onCancel={()=>{setDraftRequest(undefined);setEditing(null);clearEdit()}} onSaved={()=>{setDraftRequest(undefined);setEditing(null);clearEdit();setReload(x=>x+1)}} onManagePlacements={(assessment)=>{setDraftRequest(undefined);setEditing(null);clearEdit();setPlacing(assessment)}}/>;
const safeRows = rows || [];
return <main dir="rtl" className="mx-auto max-w-7xl space-y-4">{confirmDialog}
  <section className="rounded-3xl bg-slate-950 p-5 text-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-xs font-black text-amber-400">
          {isBarcodeTab ? 'BARCODE & PUBLIC SESSIONS' : 'ASSESSMENT CENTER'}
        </p>
        <h1 className="mt-1 text-2xl font-black flex items-center gap-2">
          {isBarcodeTab ? <QrCode size={26} className="text-cyan-400" /> : null}
          {isBarcodeTab ? 'اختبارات باركود QR والجلسات' : 'مركز الاختبارات'}
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          {isBarcodeTab
            ? 'توليد وطباعة بطاقات الباركود QR للاختبارات ومتابعة مشاركات الطلاب العامة.'
            : 'إنشاء الاختبارات وإدارتها ومراجعتها وتوزيعها على المسارات والمدارس.'}
        </p>
      </div>
      <button onClick={()=>setEditing('')} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 font-black text-slate-950">
        <Plus size={18}/>اختبار جديد
      </button>
    </div>
  </section>

  {isBarcodeTab ? (
    <div className="rounded-2xl border border-cyan-200 bg-cyan-50/70 p-4 text-xs font-bold leading-6 text-cyan-950">
      اختر أي اختبار منشور أدناه واضغط على زر <span className="rounded-md bg-cyan-600 px-2 py-0.5 text-white">الجلسات والباركود</span> لعرض الباركود الخاص به، أو نسخه، أو طباعة ورقة الباركود فورًا.
    </div>
  ) : null}
<section className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2 xl:grid-cols-6"><select aria-label="المسار" value={pathId} onChange={e=>{setPathId(e.target.value);setPage(1)}} className="rounded-xl border p-2"><option value="">كل المسارات</option>{taxonomy.paths.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><select aria-label="المادة" value={subjectId} onChange={e=>{setSubjectId(e.target.value);setPage(1)}} className="rounded-xl border p-2"><option value="">كل المواد</option>{subjects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><select aria-label="الحالة" value={status} onChange={e=>{setStatus(e.target.value as AssessmentWorkflowStatus|'');setPage(1)}} className="rounded-xl border p-2"><option value="">كل الحالات</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select aria-label="نوع الاختبار" value={kind} onChange={e=>{setKind(e.target.value as 'normal'|'mock'|'');setPage(1)}} className="rounded-xl border p-2"><option value="">كل الأنواع</option><option value="normal">اختبار عادي</option><option value="mock">محاكي قياس</option></select><label className="relative lg:col-span-2"><Search className="absolute right-3 top-2.5" size={18}/><input aria-label="بحث الاختبارات" value={search} onChange={e=>setSearch(e.target.value)} placeholder="بحث بالعنوان أو الكود" className="w-full rounded-xl border py-2 pr-10 pl-3"/></label></section>
{waiting?<div className="rounded-2xl bg-amber-50 p-5 font-bold text-amber-800">اختر المسار ثم المادة لعرض اختبارات نطاقك فقط.</div>:null}{error?<div className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{error}</div>:null}{notice?<div className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">{notice}</div>:null}
<section className="overflow-hidden rounded-2xl border bg-white"><div className="flex flex-wrap items-center justify-between gap-2 border-b p-4"><div className="flex items-center gap-2 font-black">{safeRows.length>0?<input type="checkbox" aria-label="تحديد جميع الاختبارات" checked={selectedIds.length===safeRows.length} onChange={()=>setSelectedIds(selectedIds.length===safeRows.length?[]:safeRows.map(r=>r.id))} className="h-4 w-4 rounded border-gray-300 text-indigo-600"/>:null}<ClipboardList size={20}/>الاختبارات المعروضة <span className="rounded-full bg-gray-100 px-2 py-1 text-xs">{safeRows.length}</span></div><div className="flex items-center gap-2">{selectedIds.length>0?<button type="button" disabled={bulkDeleting} onClick={()=>void bulkDeleteSelected()} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"><Trash2 size={14}/>{bulkDeleting?'جاري الحذف...':`حذف المحدد (${selectedIds.length})`}</button>:null}<button onClick={()=>setReload(x=>x+1)} aria-label="تحديث" className="rounded-lg p-2"><RefreshCcw size={17}/></button></div></div>{busy?<div className="p-8 text-center font-bold text-gray-500">جاري التحميل...</div>:safeRows.length===0&&!waiting?<div className="p-8 text-center text-gray-500">{teacher&&!admin?'لا توجد اختبارات في نطاقك. يظهر هنا فقط الاختبارات التي أنشأتها أو التي أُسند إليك عبر إسناد تدريس نشط؛ تواصل مع مدير المدرسة لإضافة الإسناد.':'لا توجد اختبارات مطابقة.'}</div>:<div className="divide-y">{safeRows.map(x=><article key={x.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><input type="checkbox" aria-label={`تحديد ${x.title}`} checked={selectedIds.includes(x.id)} onChange={()=>toggleSelected(x.id)} className="mt-1 h-4 w-4 rounded border-gray-300 text-indigo-600"/><div><div className="flex flex-wrap items-center gap-2"><h2 className="font-black text-gray-900">{x.title}</h2><span className={x.kind==='mock'?'rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-800':'rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700'}>{x.kind==='mock'?'محاكي قياس':'اختبار عادي'}</span><span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-bold">{labels[x.workflowStatus]}</span>{x.isPublished?<span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700"><CheckCircle2 size={13}/>منشور</span>:null}{assessmentReadinessIssue(x)?<span title="اضبط ظهور الاختبار أو أضف مكان ظهور من «أماكن الظهور»" className="rounded-full bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">{assessmentReadinessIssue(x)}</span>:null}</div><p className="mt-1 text-xs text-gray-400">{x.code} · الإصدار {x.currentVersion}</p></div></div><div className="flex flex-wrap gap-2">{x.isPublished?<><button onClick={()=>setPlacing(x)} className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-black text-indigo-800"><MapPinned size={16}/>أماكن الظهور</button><button onClick={()=>setSessioning(x)} className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-black transition ${isBarcodeTab ? 'border-cyan-400 bg-cyan-600 text-white shadow-xs' : 'border-cyan-200 bg-cyan-50 text-cyan-800'}`}><RadioTower size={16}/>{isBarcodeTab ? 'الجلسات والباركود' : 'الجلسات'}</button></>:null}<Link to={`/admin-dashboard/assessments/${x.id}/prepared`} className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-2 text-sm font-black text-violet-800">الاختبارات المُعدّة</Link><button onClick={()=>setEditing(x.id)} className="rounded-xl border px-4 py-2 text-sm font-black">فتح / تعديل</button><button type="button" onClick={()=>void deleteSingle(x)} className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-black text-rose-700 hover:bg-rose-100"><Trash2 size={15}/>حذف</button></div></article>)}</div>}</section>
<div className="flex justify-between"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 disabled:opacity-40"><ChevronRight size={17}/>السابق</button><span className="py-2 text-sm font-bold">صفحة {page}</span><button disabled={!hasMore} onClick={()=>setPage(p=>p+1)} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 disabled:opacity-40">التالي<ChevronLeft size={17}/></button></div></main>}
