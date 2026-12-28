import { useEffect, useRef, useState, type FormEvent } from 'react';
import { assessmentClient } from '../../assessment/api/assessment-client';
import { DirectorBankFilters } from './director-assessments/DirectorBankFilters';
import { useDirectorBankFilters } from './director-assessments/useDirectorBankFilters';
import { addDirectorPageQuestions, directorBankSurface, usesAdvancedPicker } from './director-assessments/directorPickerLogic';

import type { TaxonomyPath, TaxonomySubject } from '../../content/api/content-types';
import {
  organizationsClient,
  type DirectorAssessmentQuestion,
  type DirectorAssessmentCandidate,
  type DirectorAssessmentSettings,
} from '../api/organizations-client';

interface MockSectionDraft {
  localId: string;
  title: string;
  subjectId: string;
  timeLimitMinutes: number;
  domain: string;
  questionIds: string[];
}

interface Props {
  schoolId:string;
  bankFiltersEnabled:boolean;
  classes:{classId:string;className:string}[];
  paths:TaxonomyPath[];
  subjects:TaxonomySubject[];
  getCsrfToken:()=>Promise<string>;
  onCreated:()=>void;
  onClose:()=>void;
}

// Mounted per school and opened section: late responses from A cannot commit
// into B (or A again after an intervening visit).
export function DirectorAssessmentCreator({schoolId,bankFiltersEnabled,classes,paths,subjects,getCsrfToken,onCreated,onClose}:Props){
  const [title,setTitle]=useState('');
  const [targetScope,setTargetScope]=useState<'class'|'classes'|'school'|'selected'>('class');
  const [classId,setClassId]=useState(classes[0]?.classId||'');
  const [classIds,setClassIds]=useState<string[]>([]);
  const [studentIds,setStudentIds]=useState<string[]>([]);
  const [selectedCandidates,setSelectedCandidates]=useState<Record<string,DirectorAssessmentCandidate>>({});
  const [studentSearch,setStudentSearch]=useState('');
  const [studentPage,setStudentPage]=useState(1);
  const [candidates,setCandidates]=useState<DirectorAssessmentCandidate[]>([]);
  const [studentHasMore,setStudentHasMore]=useState(false);
  const [studentLoading,setStudentLoading]=useState(false);
  const [studentError,setStudentError]=useState('');
  const [pathId,setPathId]=useState('');
  const [subjectId,setSubjectId]=useState('');
  const [search,setSearch]=useState('');
  const [searchDraft,setSearchDraft]=useState('');
  const [questionRetry,setQuestionRetry]=useState(0);
  const [page,setPage]=useState(1);
  const [questions,setQuestions]=useState<DirectorAssessmentQuestion[]>([]);
  const [selected,setSelected]=useState<string[]>([]);
  const [settings,setSettings]=useState<DirectorAssessmentSettings>({
    maxAttempts:3,passingScore:60,timeLimitMinutes:60,optionLayout:'auto',randomizeQuestions:true,randomizeOptions:false,
    showProgressBar:true,requireAnswerBeforeNext:false,allowQuestionReview:true,showAnswers:true,showResultsReport:true,showExplanations:true,
  });
  const [assessmentKind,setAssessmentKind]=useState<'normal'|'practice'|'mock'>('normal');
  const [practiceFeedback,setPracticeFeedback]=useState<'after_submission'|'after_answer'>('after_submission');
  const [selectCount,setSelectCount]=useState(10);
  const [mockCategory,setMockCategory]=useState<'qudrat'|'tahsili'|'specialized'>('qudrat');
  const [mockTargetScore,setMockTargetScore]=useState(80);
  const [mockStrictSectionLock,setMockStrictSectionLock]=useState(true);
  const [mockPresentationMode,setMockPresentationMode]=useState<'qiyas_strict'|'flexible'>('qiyas_strict');
  const [mockSections,setMockSections]=useState<MockSectionDraft[]>([
    {localId:'sec-1',title:'القسم الأول',subjectId:'',timeLimitMinutes:25,domain:'general',questionIds:[]},
  ]);
  const [activeSectionIdx,setActiveSectionIdx]=useState(0);
  const [loading,setLoading]=useState(false);
  const [hasMore,setHasMore]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [pickerError,setPickerError]=useState('');
  const alive=useRef(true);
  const requestKey=useRef(crypto.randomUUID());

  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
  const activeSection=mockSections[activeSectionIdx]||mockSections[0];
  const effectiveSubjectId=assessmentKind==='mock'?(activeSection?.subjectId||''):subjectId;
  const surface=directorBankSurface(assessmentKind);
  const bankFilters=useDirectorBankFilters(bankFiltersEnabled,pathId,effectiveSubjectId,assessmentKind==='mock'?activeSection?.localId||'':assessmentKind,surface);
  const {collectionId,skillIds,difficulty}=bankFilters.filter;
  const advanced=usesAdvancedPicker(bankFiltersEnabled,bankFilters.filter);
  const pickerKey=JSON.stringify([schoolId,pathId,effectiveSubjectId,assessmentKind,activeSection?.localId,search,page,collectionId,skillIds,difficulty,advanced]);
  const [loadedKey,setLoadedKey]=useState('');
  const visibleQuestions=loadedKey===pickerKey?questions:[];
  useEffect(()=>{
    const controller=new AbortController();
    setQuestions([]);setHasMore(false);setPickerError('');setLoading(false);
    if(!pathId||!effectiveSubjectId)return()=>controller.abort();
    setLoading(true);
    const timer=setTimeout(()=>{
      const result=advanced
        ? assessmentClient.questions(pathId,effectiveSubjectId,search.trim(),difficulty==='all'?undefined:difficulty,30,controller.signal,page,collectionId||undefined,schoolId,skillIds,surface).then(result=>({
          ...result,items:result.items.filter(q=>q.ownerType==='platform'||(q.ownerType==='school'&&q.ownerId===schoolId)).filter(q=>q.type==='mcq'||q.type==='true_false').map(q=>({...q,imageUrl:q.imageUrl||'',imageAlt:''}))
        }))
        : organizationsClient.directorAssessmentQuestions(schoolId,pathId,effectiveSubjectId,search.trim(),page,controller.signal);
      result
        .then(result=>{if(!controller.signal.aborted&&alive.current){setQuestions(result.items);setHasMore(result.hasMore);setLoadedKey(pickerKey)}})
        .catch(err=>{if(!controller.signal.aborted&&alive.current)setPickerError(err instanceof Error?err.message:'تعذر تحميل الأسئلة المعتمدة')})
        .finally(()=>{if(!controller.signal.aborted&&alive.current)setLoading(false)});
    },250);
    return()=>{clearTimeout(timer);controller.abort()};
  },[pickerKey,schoolId,pathId,effectiveSubjectId,search,page,questionRetry,advanced,collectionId,skillIds,difficulty,surface]);

  useEffect(()=>{
    const controller=new AbortController();
    setCandidates([]);setStudentHasMore(false);setStudentError('');setStudentLoading(false);
    if(targetScope!=='selected')return()=>controller.abort();
    setStudentLoading(true);
    const timer=setTimeout(()=>{
      organizationsClient.directorAssessmentEligibleStudents(schoolId,studentSearch.trim(),studentPage,controller.signal)
        .then(result=>{if(!controller.signal.aborted&&alive.current){setCandidates(result.items);setStudentHasMore(result.hasMore)}})
        .catch(err=>{if(!controller.signal.aborted&&alive.current)setStudentError(err instanceof Error?err.message:'تعذر تحميل الطلاب')})
        .finally(()=>{if(!controller.signal.aborted&&alive.current)setStudentLoading(false)});
    },200);
    return()=>{clearTimeout(timer);controller.abort()};
  },[schoolId,targetScope,studentSearch,studentPage]);

  function changePath(next:string){
    setPathId(next);setSubjectId('');setSelected([]);setSearch('');setSearchDraft('');setPage(1);
    setMockSections([{localId:'sec-1',title:'القسم الأول',subjectId:'',timeLimitMinutes:25,domain:'general',questionIds:[]}]);
    setActiveSectionIdx(0);
  }
  function changeSubject(next:string){setSubjectId(next);setSelected([]);setSearch('');setSearchDraft('');setPage(1)}
  function submitQuestionSearch(){setSearch(searchDraft.trim());setPage(1);setQuestionRetry(value=>value+1)}
  function toggle(id:string){
    if(assessmentKind==='mock'){
      if(mockSections.some((sec,idx)=>idx!==activeSectionIdx&&sec.questionIds.includes(id)))return;
      setMockSections(prev=>prev.map((sec,idx)=>{
        if(idx!==activeSectionIdx)return sec;
        return {...sec,questionIds:sec.questionIds.includes(id)?sec.questionIds.filter(q=>q!==id):[...sec.questionIds,id]};
      }));
      return;
    }
    setSelected(prev=>prev.includes(id)?prev.filter(q=>q!==id):[...prev,id]);
  }
  function toggleClass(id:string){setClassIds(prev=>prev.includes(id)?prev.filter(value=>value!==id):[...prev,id])}
  function toggleStudent(candidate:DirectorAssessmentCandidate){
    setSelectedCandidates(prev=>({...prev,[candidate.studentId]:candidate}));
    setStudentIds(prev=>prev.includes(candidate.studentId)?prev.filter(id=>id!==candidate.studentId):[...prev,candidate.studentId]);
  }

  const validAudience=targetScope==='school'||(targetScope==='class'&&Boolean(classId))||(targetScope==='classes'&&classIds.length>=2)||(targetScope==='selected'&&(classIds.length+studentIds.length)>0);
  const validMockSections=mockSections.length>0&&mockSections.every(sec=>sec.title.trim().length>=2&&Boolean(sec.subjectId)&&sec.questionIds.length>0);
  const canSubmit=Boolean(title.trim()&&pathId&&validAudience&&(assessmentKind!=='mock'?Boolean(subjectId&&selected.length>0):validMockSections));
  const activeSelectedIds=assessmentKind==='mock'?(activeSection?.questionIds||[]):selected;
  const totalSelectedCount=assessmentKind==='mock'?mockSections.reduce((sum,sec)=>sum+sec.questionIds.length,0):selected.length;
  const otherSelectedIds=assessmentKind==='mock'?mockSections.flatMap((sec,idx)=>idx===activeSectionIdx?[]:sec.questionIds):[];
  function addVisibleQuestions(){
    const ids=visibleQuestions.map(q=>q.id);
    if(assessmentKind==='mock'){
      setMockSections(prev=>prev.map((sec,idx)=>idx===activeSectionIdx?{...sec,questionIds:addDirectorPageQuestions(sec.questionIds,ids,otherSelectedIds,selectCount,Math.min(200,500-otherSelectedIds.length))}:sec));
    }else setSelected(prev=>addDirectorPageQuestions(prev,ids,[],selectCount,500));
  }
  function changeKind(next:'normal'|'practice'|'mock'){setAssessmentKind(next);setPage(1);setSearch('');setSearchDraft('')}

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(saving||!canSubmit)return;
    setSaving(true);setError('');
    try{
      const csrf=await getCsrfToken();
      if(assessmentKind==='mock'){
        await organizationsClient.createDirectorMockAssessment(schoolId,{
          title:title.trim(),
          targetScope,
          classId:targetScope==='class'?classId:'',
          classIds:targetScope==='classes'||targetScope==='selected'?classIds:[],
          studentIds:targetScope==='selected'?studentIds:[],
          pathId,
          assessmentKind:'mock',
          mockCategory,
          mockTargetScore,
          mockStrictSectionLock,
          mockPresentationMode,
          sections:mockSections.map(sec=>({
            title:sec.title.trim(),
            subjectId:sec.subjectId,
            timeLimitMinutes:sec.timeLimitMinutes>0?sec.timeLimitMinutes:undefined,
            domain:sec.domain.trim()||'general',
            strictLock:mockStrictSectionLock,
            questionIds:sec.questionIds,
          })),
          settings,
        },csrf,requestKey.current);
      }else{
        await organizationsClient.createDirectorAssessment(schoolId,{
          title:title.trim(),targetScope,classId:targetScope==='class'?classId:'',classIds:targetScope==='classes'||targetScope==='selected'?classIds:[],studentIds:targetScope==='selected'?studentIds:[],pathId,subjectId,questionIds:selected,normalMode:assessmentKind==='practice'?'practice':'exam',practiceFeedbackMode:assessmentKind==='practice'?practiceFeedback:'after_submission',settings,
        },csrf,requestKey.current);
      }
      if(!alive.current)return;
      requestKey.current=crypto.randomUUID();
      onCreated();
    }catch(e){if(alive.current)setError(e instanceof Error?e.message:'تعذر إنشاء الاختبار')}
    finally{if(alive.current)setSaving(false)}
  }

  return <form onSubmit={event=>void submit(event)} aria-label="نموذج إنشاء اختبار مدرسي" className="mt-5 min-w-0 space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-black text-indigo-950">إنشاء اختبار من الأسئلة المعتمدة</h3>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={()=>changeKind('normal')} className={`rounded-lg px-3 py-1.5 text-xs font-black ${assessmentKind==='normal'?'bg-indigo-700 text-white':'border border-indigo-200 bg-white text-slate-700'}`}>اختبار اعتيادي</button>
        <button type="button" onClick={()=>changeKind('practice')} className={`rounded-lg px-3 py-1.5 text-xs font-black ${assessmentKind==='practice'?'bg-indigo-700 text-white':'border border-indigo-200 bg-white text-slate-700'}`}>تدريب</button>
        <button type="button" onClick={()=>changeKind('mock')} className={`rounded-lg px-3 py-1.5 text-xs font-black ${assessmentKind==='mock'?'bg-indigo-700 text-white':'border border-indigo-200 bg-white text-slate-700'}`}>محاكاة متعددة الأقسام</button>
        <button type="button" onClick={onClose} className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold">إلغاء</button>
      </div>
    </div>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <label className="min-w-0 text-xs font-black text-slate-700">عنوان الاختبار<input aria-label="عنوان الاختبار المدرسي" required minLength={2} maxLength={240} value={title} onChange={e=>setTitle(e.target.value)} className="mt-1.5 w-full min-w-0 rounded-xl border bg-white px-3 py-2 text-sm" placeholder="مثال: اختبار الرياضيات - الفصل الأول"/></label>
      <label className="min-w-0 text-xs font-black text-slate-700">المستهدف<select aria-label="نطاق اختبار المدرسة" value={targetScope} onChange={e=>setTargetScope(e.target.value as 'class'|'classes'|'school'|'selected')} className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2 text-sm"><option value="class">فصل محدد</option><option value="classes">فصول متعددة — اختبار مركزي</option><option value="selected">فصول وطلاب محددون بالاسم</option><option value="school">طلاب المدرسة كاملة</option></select></label>
      {targetScope==='class'?<label className="min-w-0 text-xs font-black text-slate-700">الفصل<select aria-label="فصل الاختبار المدرسي" required value={classId} onChange={e=>setClassId(e.target.value)} className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2 text-sm"><option value="">اختر الفصل</option>{classes.map(c=><option key={c.classId} value={c.classId}>{c.className}</option>)}</select></label>:null}
      {targetScope==='classes'||targetScope==='selected'?<fieldset aria-label="الفصول المستهدفة للاختبار المركزي" className="min-w-0 space-y-2 rounded-xl border border-indigo-200 bg-white p-3 sm:col-span-2 xl:col-span-3"><legend className="px-1 text-xs font-black text-slate-700">{targetScope==='classes'?'اختر فصلين على الأقل':'اختر فصولًا إن رغبت'} — {classIds.length} محدد</legend><div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-3">{classes.map(c=><label key={c.classId} className="flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm"><input aria-label={`اختيار الفصل ${c.className}`} type="checkbox" checked={classIds.includes(c.classId)} onChange={()=>toggleClass(c.classId)} className="h-4 w-4 shrink-0"/><span className="min-w-0 break-words">{c.className}</span></label>)}</div>{targetScope==='classes'&&classes.length<2?<p role="status" className="text-xs text-amber-800">يلزم وجود فصلين نشطين على الأقل لإنشاء اختبار مركزي لعدة فصول.</p>:null}</fieldset>:null}
      {targetScope==='selected'?<fieldset aria-label="اختيار الطلاب بالاسم" className="min-w-0 space-y-3 rounded-xl border border-indigo-200 bg-white p-3 sm:col-span-2 xl:col-span-3"><legend className="px-1 text-xs font-black text-slate-700">الطلاب بالاسم — يمكن الجمع بينهم وبين الفصول</legend>
        <label className="block text-xs font-bold">ابحث عن طالب<input aria-label="بحث طلاب الاختبار" value={studentSearch} onChange={event=>{setStudentSearch(event.target.value);setStudentPage(1)}} className="mt-1 w-full min-w-0 rounded-lg border px-3 py-2 text-sm" placeholder="اسم الطالب"/></label>
        <p className="text-xs font-black text-indigo-700">تم اختيار {studentIds.length} طالب</p>
        {studentIds.length>0?<div aria-label="الطلاب المختارون" className="flex flex-wrap gap-2">{studentIds.map(id=><button type="button" key={id} onClick={()=>setStudentIds(prev=>prev.filter(candidate=>candidate!==id))} className="max-w-full break-words rounded-lg bg-indigo-100 px-2 py-1 text-xs font-bold text-indigo-900">{selectedCandidates[id]?.name||id} ×</button>)}</div>:null}
        {studentLoading?<p role="status" className="text-xs text-slate-500">جار تحميل الطلاب…</p>:null}
        {studentError?<p role="alert" className="text-xs text-rose-700">{studentError}</p>:null}
        <div className="grid max-h-48 min-w-0 gap-2 overflow-y-auto sm:grid-cols-2">{candidates.map(candidate=><label key={candidate.studentId} className="flex min-w-0 items-center gap-2 rounded-lg border p-2 text-sm"><input aria-label={`اختيار الطالب ${candidate.name}`} type="checkbox" checked={studentIds.includes(candidate.studentId)} onChange={()=>toggleStudent(candidate)}/><span className="min-w-0 break-words">{candidate.name}<small className="block text-slate-500">{candidate.className}</small></span></label>)}</div>
        <div className="flex items-center justify-between gap-2 text-xs font-bold"><button type="button" disabled={studentPage===1||studentLoading} onClick={()=>setStudentPage(p=>p-1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">السابق للطلاب</button><span>صفحة الطلاب {studentPage}</span><button type="button" disabled={!studentHasMore||studentLoading} onClick={()=>setStudentPage(p=>p+1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">التالي للطلاب</button></div>
      </fieldset>:null}
      <label className="min-w-0 text-xs font-black text-slate-700">المسار<select aria-label="مسار الاختبار المدرسي" required value={pathId} onChange={e=>changePath(e.target.value)} className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2 text-sm"><option value="">اختر المسار</option>{paths.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {assessmentKind!=='mock'?<label className="min-w-0 text-xs font-black text-slate-700">المادة<select aria-label="مادة الاختبار المدرسي" required value={subjectId} onChange={e=>changeSubject(e.target.value)} disabled={!pathId} className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2 text-sm"><option value="">اختر المادة</option>{subjects.filter(s=>s.pathId===pathId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>:null}
      <label className="min-w-0 text-xs font-black text-slate-700">البحث في الأسئلة<div className="mt-1.5 flex min-w-0 gap-2"><input aria-label="البحث في الأسئلة" value={searchDraft} onChange={e=>setSearchDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();submitQuestionSearch()}}} disabled={!effectiveSubjectId} className="min-w-0 flex-1 rounded-xl border bg-white px-3 py-2 text-sm" placeholder="الكود أو جزء من السؤال"/><button type="button" disabled={!effectiveSubjectId||loading} onClick={submitQuestionSearch} className="rounded-xl border bg-white px-3 text-sm disabled:opacity-40">بحث</button></div></label>
    </div>
    {assessmentKind==='mock'?<fieldset aria-label="إعدادات اختبار المحاكاة والأقسام" className="min-w-0 space-y-3 rounded-xl border border-indigo-200 bg-white p-3">
      <legend className="px-1 text-xs font-black text-indigo-900">إعدادات المحاكاة متعددة المواد والأقسام</legend>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-bold text-slate-700">تصنيف المحاكاة<select aria-label="تصنيف المحاكاة" value={mockCategory} onChange={e=>setMockCategory(e.target.value as 'qudrat'|'tahsili'|'specialized')} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"><option value="qudrat">القدرات العامة</option><option value="tahsili">التحصيلي</option><option value="specialized">تخصصي</option></select></label>
        <label className="text-xs font-bold text-slate-700">الدرجة المستهدفة (%)<input aria-label="الدرجة المستهدفة للمحاكاة" type="number" min={0} max={100} value={mockTargetScore} onChange={e=>setMockTargetScore(Number(e.target.value))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-bold text-slate-700">نمط العرض<select aria-label="نمط عرض المحاكاة" value={mockPresentationMode} onChange={e=>setMockPresentationMode(e.target.value as 'qiyas_strict'|'flexible')} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm"><option value="qiyas_strict">نظام قياس الصارم</option><option value="flexible">مرن بين الأقسام</option></select></label>
        <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold text-slate-700 self-end"><input type="checkbox" aria-label="قفل التنقل الصارم بين الأقسام" checked={mockStrictSectionLock} onChange={e=>setMockStrictSectionLock(e.target.checked)} className="h-4 w-4 shrink-0"/><span>قفل الأقسام بعد الإغلاق</span></label>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black text-slate-700">أقسام الاختبار ({mockSections.length})</span>
          <button type="button" onClick={()=>{const nextIdx=mockSections.length;setMockSections(prev=>[...prev,{localId:`sec-${Date.now()}`,title:`القسم ${nextIdx+1}`,subjectId:'',timeLimitMinutes:25,domain:'general',questionIds:[]}]);setActiveSectionIdx(nextIdx);setPage(1);}} className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-black text-indigo-800">+ إضافة قسم</button>
        </div>
        <div className="grid gap-2">
          {mockSections.map((sec,idx)=><div key={sec.localId} className={`grid gap-2 rounded-xl border p-3 sm:grid-cols-12 items-end ${idx===activeSectionIdx?'border-indigo-500 bg-indigo-50/40':'border-slate-200 bg-slate-50/40'}`}>
            <label className="sm:col-span-3 text-xs font-bold text-slate-700">اسم القسم<input aria-label={`اسم القسم ${idx+1}`} value={sec.title} onChange={e=>setMockSections(prev=>prev.map((s,i)=>i===idx?{...s,title:e.target.value}:s))} className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs"/></label>
            <label className="sm:col-span-3 text-xs font-bold text-slate-700">مادة القسم<select aria-label={`مادة القسم ${idx+1}`} value={sec.subjectId} disabled={!pathId} onChange={e=>{const val=e.target.value;setMockSections(prev=>prev.map((s,i)=>i===idx?{...s,subjectId:val,questionIds:[]}:s));setActiveSectionIdx(idx);setPage(1);}} className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs"><option value="">اختر المادة</option>{subjects.filter(s=>s.pathId===pathId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="sm:col-span-2 text-xs font-bold text-slate-700">المدة (د)<input aria-label={`مدة القسم ${idx+1}`} type="number" min={1} max={600} value={sec.timeLimitMinutes} onChange={e=>setMockSections(prev=>prev.map((s,i)=>i===idx?{...s,timeLimitMinutes:Number(e.target.value)}:s))} className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs"/></label>
            <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={()=>{setActiveSectionIdx(idx);setPage(1);}} className={`rounded-lg px-2.5 py-1.5 text-xs font-black ${idx===activeSectionIdx?'bg-indigo-700 text-white':'border bg-white text-indigo-700'}`}>{idx===activeSectionIdx?`انتقاء الأسئلة (${sec.questionIds.length})`:`تحديد الأسئلة (${sec.questionIds.length})`}</button>
              {mockSections.length>1?<button type="button" onClick={()=>{setMockSections(prev=>prev.filter((_,i)=>i!==idx));setActiveSectionIdx(0);}} className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-bold text-rose-700">حذف</button>:null}
            </div>
          </div>)}
        </div>
      </div>
    </fieldset>:null}
    <DirectorBankFilters enabled={bankFiltersEnabled} subjectId={effectiveSubjectId} model={bankFilters} resetPage={()=>setPage(1)}/>
    {assessmentKind==='practice'?<label className="block text-xs font-bold text-slate-700">توقيت عرض التصحيح<select aria-label="توقيت تصحيح التدريب" value={practiceFeedback} onChange={e=>setPracticeFeedback(e.target.value as typeof practiceFeedback)} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"><option value="after_submission">بعد تسليم التدريب</option><option value="after_answer">بعد كل إجابة محفوظة (لا يمكن تعديلها بعد كشف الحل)</option></select></label>:null}
    <fieldset aria-label="إعدادات الاختبار المدرسي" className="min-w-0 space-y-3 rounded-xl border border-indigo-200 bg-white p-3"><legend className="px-1 text-xs font-black text-slate-800">إعدادات الاختبار — مثل منشئ الاختبارات القديم</legend>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-bold text-slate-700">درجة النجاح (%)<input aria-label="درجة النجاح للاختبار" type="number" min={0} max={100} step={1} required value={settings.passingScore} onChange={e=>setSettings(prev=>({...prev,passingScore:Number(e.target.value)}))} className="mt-1 w-full min-w-0 rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-bold text-slate-700">الوقت (دقائق؛ 0 بلا حد)<input aria-label="مدة الاختبار بالدقائق" type="number" min={0} max={1440} required value={settings.timeLimitMinutes} onChange={e=>setSettings(prev=>({...prev,timeLimitMinutes:Number(e.target.value)}))} className="mt-1 w-full min-w-0 rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-bold text-slate-700">المحاولات المسموحة<input aria-label="عدد محاولات الاختبار" type="number" min={1} max={100} required value={settings.maxAttempts} onChange={e=>setSettings(prev=>({...prev,maxAttempts:Number(e.target.value)}))} className="mt-1 w-full min-w-0 rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-bold text-slate-700">توزيع الاختيارات<select aria-label="طريقة عرض اختيارات الاختبار" value={settings.optionLayout} onChange={e=>setSettings(prev=>({...prev,optionLayout:e.target.value as DirectorAssessmentSettings['optionLayout']}))} className="mt-1 w-full min-w-0 rounded-lg border bg-white px-3 py-2 text-sm"><option value="auto">تلقائي</option><option value="two_columns">اختياران في الصف</option><option value="horizontal">أفقي للشاشات الواسعة</option></select></label>
      </div>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {([
          ['randomizeQuestions','خلط ترتيب أسئلة الاختبار'],
          ['randomizeOptions','خلط ترتيب الإجابات'],
          ['showProgressBar','إظهار شريط التقدم'],
          ['requireAnswerBeforeNext','منع تخطي السؤال دون إجابة'],
          ['allowQuestionReview','السماح بمراجعة الأسئلة'],
          ['showAnswers','إظهار الإجابات بعد الاختبار'],
          ['showResultsReport','إظهار تقرير الطالب بعد الانتهاء'],
          ['showExplanations','إظهار الشرح بعد الاختبار'],
        ] as const).map(([key,label])=><label key={key} className="flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold text-slate-700"><input type="checkbox" aria-label={label} checked={settings[key]} onChange={e=>setSettings(prev=>({...prev,[key]:e.target.checked}))} className="h-4 w-4 shrink-0"/><span className="min-w-0 break-words">{label}</span></label>)}
      </div>
      <p className="text-xs text-slate-500">عرض اختيارين أو عرض أفقي يطبّق على المساحات المناسبة؛ على الجوال تظل الاختيارات عمودية.</p>
    </fieldset>
    <div className="min-w-0 rounded-xl border border-indigo-100 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-black">الأسئلة المعتمدة فقط</p><span className="text-xs font-black text-indigo-700">تم اختيار {totalSelectedCount} سؤال</span></div>
      {loading?<p role="status" className="mt-3 text-xs text-slate-500">جار تحميل الأسئلة…</p>:null}
      {pickerError?<p role="alert" className="mt-3 text-xs font-bold text-rose-700">{pickerError} <button type="button" onClick={()=>setQuestionRetry(value=>value+1)} className="underline">إعادة المحاولة</button></p>:null}
      {!effectiveSubjectId?<p className="mt-3 text-xs text-slate-500">اختر المسار والمادة لعرض الأسئلة.</p>:null}
      {effectiveSubjectId&&!loading&&!pickerError&&visibleQuestions.length===0?<p className="mt-3 text-xs text-slate-500">لا توجد أسئلة معتمدة مطابقة.</p>:null}
      {visibleQuestions.length>0?<div className="mt-2 flex flex-wrap items-center gap-2 text-xs"><label>عدد إضافي من الصفحة الحالية <select aria-label="عدد الأسئلة من الصفحة" value={selectCount} onChange={e=>setSelectCount(Number(e.target.value))} className="rounded-lg border p-1">{[5,10,15,20,30].map(n=><option key={n}>{n}</option>)}</select></label><button type="button" onClick={addVisibleQuestions} className="rounded-lg border px-2 py-1 font-bold">إضافة الأسئلة المتاحة من الصفحة</button></div>:null}
      <div className="mt-3 grid max-h-80 min-w-0 gap-2 overflow-y-auto">{visibleQuestions.map(q=><label key={q.id} className="flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-3 hover:bg-slate-50"><input type="checkbox" checked={activeSelectedIds.includes(q.id)} disabled={otherSelectedIds.includes(q.id)} onChange={()=>toggle(q.id)} aria-label={`اختيار السؤال ${q.questionCode}`} className="mt-1 h-4 w-4 shrink-0"/><span className="min-w-0 flex-1"><strong className="block break-words text-xs text-indigo-800">{q.questionCode}{otherSelectedIds.includes(q.id)?' — مختار في قسم آخر':''}</strong><span className="mt-1 block break-words text-sm text-slate-700">{q.text||q.imageAlt||'سؤال مصور'}</span>{q.imageUrl?<img src={q.imageUrl} alt={q.imageAlt||`صورة ${q.questionCode}`} loading="lazy" className="mt-2 max-h-44 max-w-full rounded-lg object-contain"/>:null}</span></label>)}</div>
      {effectiveSubjectId?<div className="mt-3 flex items-center justify-between gap-2 text-xs font-bold"><button type="button" disabled={page===1||loading} onClick={()=>setPage(v=>v-1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">السابق</button><span>صفحة {page}</span><button type="button" disabled={loadedKey!==pickerKey||!hasMore||loading} onClick={()=>setPage(v=>v+1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">التالي</button></div>:null}
    </div>
    {error?<p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{error}</p>:null}
    <div className="flex flex-wrap items-center gap-3"><button type="submit" disabled={saving||!canSubmit} className="rounded-xl bg-indigo-700 px-5 py-2.5 text-sm font-black text-white disabled:opacity-40">{saving?'جار نشر اختبار المدرسة…':'إنشاء ونشر للطلاب المستهدفين'}</button><p className="text-xs text-slate-600">الاختبار خاص بالمدرسة؛ لا يُنشر على المنصة العامة.</p></div>
  </form>;
}
