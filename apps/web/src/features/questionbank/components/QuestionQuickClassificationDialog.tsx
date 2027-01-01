import {useLayoutEffect,useRef,useState} from 'react';
import type {TaxonomySkill} from '../../content/api/content-types';
import {QuestionBankRequestError,questionBankClient,type QuestionDetail,type QuestionSkillLink,type QuestionSummary} from '../api/questionbank-client';
import {classificationNote,classificationRevision,sameClassificationHead,unchangedClassificationHead,validClassificationSelection} from '../utils/questionClassificationRevision';
import {replacePrimarySkillLinks,sameQuestionSkillLinks,validQuestionSkillLinks} from '../utils/questionSkillClassification';
import {QuestionSkillClassificationFields} from './QuestionSkillClassificationFields';
import {userFacingError} from '../../../shared/api/http';

function rejectionHint(error:unknown,saved=false){
  if(!(error instanceof QuestionBankRequestError))return '';
  if(error.status===409&&error.message.includes('تصنيف السؤال غير صالح'))return 'تصنيف غير صالح. حدّث المهارات وصحّح الروابط قبل الإرسال.';
  if(error.status===401)return 'سجّل الدخول مجددًا ثم افحص حالة السؤال.';
  if(error.status===404)return 'لم يعد السؤال متاحًا. راجع قائمة الأسئلة.';
  if(error.status===400||error.status===422)return 'راجع بيانات السؤال والمهارات قبل المتابعة.';
  if(error.status===409)return 'تعارضت حالة السؤال. راجع أحدث إصدار قبل المتابعة.';
  if(error.status!==403)return '';
  if(error.message==='Invalid CSRF token')return saved?'تعذر التحقق من الجلسة. استخدم زر التحقق وإعادة إرسال الإصدار المحفوظ.':'تعذر التحقق من الجلسة. حدّث الصفحة وراجع حالة السؤال قبل المتابعة.';
  if(error.message==='Forbidden')return 'العملية غير متاحة لصلاحيات الحساب. راجع مدير المنصة.';
  return 'راجع حالة السؤال والصلاحية.';
}

function explicitRejection(error:unknown){
  return error instanceof QuestionBankRequestError && [400,401,403,404,409,422].includes(error.status);
}
function matchesRevision(expected:QuestionDetail,actual:QuestionDetail){
  return expected.id===actual.id && expected.currentVersion===actual.currentVersion &&
    expected.pathId===actual.pathId && expected.subjectId===actual.subjectId &&
    expected.ownerType===actual.ownerType && expected.ownerId===actual.ownerId &&
    expected.assignedTeacherId===actual.assignedTeacherId && expected.assignedReviewerId===actual.assignedReviewerId &&
    expected.questionCode===actual.questionCode && expected.version.revisionNote===actual.version.revisionNote &&
    sameQuestionSkillLinks(expected.skillLinks,actual.skillLinks);
}

type Props={targets:QuestionSummary[];skills:TaxonomySkill[];getCsrf:()=>Promise<string>;onClose:()=>void;onUpdated:()=>void};
export function QuestionQuickClassificationDialog({targets,skills,getCsrf,onClose,onUpdated}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const mounted=useRef(false),running=useRef(false);
  const [details,setDetails]=useState<QuestionDetail[]>([]);
  const [requested,setRequested]=useState<QuestionSkillLink[]>([]);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[finished,setFinished]=useState(false);
  const [message,setMessage]=useState('');
  const [saved,setSaved]=useState<string[]>([]);
  useLayoutEffect(()=>{
    mounted.current=true;const abort=new AbortController(),node=dialog.current;node?.showModal();
    async function load(){
      try{
        if(!validClassificationSelection(targets))throw new Error('حدد أسئلة منصة من نفس المسار والمادة.');
        const rows:QuestionDetail[]=[];
        for(const target of targets){
          const {question}=await questionBankClient.get(target.id,abort.signal);
          if(abort.signal.aborted)return;
          if(!sameClassificationHead(target,question))throw new Error('تغيّر سؤال بعد عرض الجدول؛ أعد فتح التصنيف.');
          if(!classificationRevision(question,question.skillLinks))throw new Error('تحتاج بيانات أحد الأسئلة إلى مراجعة محرر المحتوى أولًا.');
          rows.push(question);
        }
        if(!abort.signal.aborted){setDetails(rows);if(rows.length===1)setRequested(rows[0].skillLinks.filter(link=>link.relationType!=='secondary'));}
      }catch(error){if(!abort.signal.aborted)setMessage(userFacingError(error,'تعذر تحميل التصنيف.'));}
      finally{if(!abort.signal.aborted)setLoading(false);}
    }
    void load();
    return()=>{mounted.current=false;abort.abort();node?.close();};
  },[targets]);
  const plan=details.map(question=>({question,skillLinks:replacePrimarySkillLinks(question.skillLinks,requested.filter(link=>link.relationType!=='secondary'))}));
  const needsReview=(q:QuestionDetail)=>q.version.revisionNote===classificationNote&&
    (q.workflowStatus==='draft'||q.workflowStatus==='rejected');
  const changed=plan.filter(row=>!sameQuestionSkillLinks(row.question.skillLinks,row.skillLinks)||
    (details.length>1&&needsReview(row.question)));
  const valid=details.length===targets.length&&plan.every(row=>validQuestionSkillLinks(row.question.subjectId,row.skillLinks,skills));
  const label=(links:QuestionSkillLink[])=>links.map(link=>skills.find(skill=>skill.id===link.skillId)?.name??link.skillId).join('، ');
  const [retry,setRetry]=useState<QuestionDetail|null>(null);
  const [resolved,setResolved]=useState(false);
  const reopened=details.length===1&&!changed.length&&needsReview(details[0])?details[0]:null;
  const candidate=resolved?null:retry??(!finished?reopened:null);

  const canResume=candidate&&validQuestionSkillLinks(candidate.subjectId,candidate.skillLinks,skills);
  async function resumeReview(){
    if(!candidate||!canResume||running.current)return;
    running.current=true;
    setBusy(true);
    setMessage('جارٍ التحقق من الإصدار المحفوظ...');
    let sent=false;
    try{
      const {question:current}=await questionBankClient.get(candidate.id);
      if(!mounted.current)return;
      if(!matchesRevision(candidate,current)||!validQuestionSkillLinks(current.subjectId,current.skillLinks,skills)||
        (current.workflowStatus!=='pending_review'&&current.workflowStatus!==candidate.workflowStatus)){
        setMessage('تغيّر الإصدار أو التصنيف. أعد فتح السؤال لمراجعته. لم يُرسل أي طلب تعديل.');
        setResolved(true);
        return;
      }
      if(current.workflowStatus!=='pending_review'){
        const csrf=await getCsrf();
        if(!mounted.current)return;
        sent=true;
        const {question:updated}=await questionBankClient.workflow(current.id,current.currentVersion,'pending_review','إرسال التصنيف للمراجعة',csrf);
        if(!mounted.current)return;
        if(!matchesRevision(candidate,updated)||updated.workflowStatus!=='pending_review'){
          setResolved(true);
          setMessage('لم تتطابق نتيجة الإرسال. راجع سجل الإصدارات قبل المتابعة.');
          return;
        }
      }
      setSaved(prev=>[...prev,current.id]);
      if(!sent){setFinished(true);onUpdated();}
      setResolved(true);
      setMessage(`الإصدار ${current.currentVersion} للسؤال ${current.questionCode} بانتظار المراجعة. لم يُنشأ إصدار آخر. أعد فتح الجدول لمراجعة بقية الدفعة.`);
    }catch(error){
      if(mounted.current)setMessage(!sent?'تعذر التحقق من النسخة. لم يُرسل طلب تعديل.':explicitRejection(error)
        ?`رُفض إرسال الإصدار المحفوظ. ${rejectionHint(error,true)}`
        :'لم يتأكد الإرسال. تحقّق من الحالة قبل المتابعة.');
    }finally{
      running.current=false;
      if(mounted.current){setBusy(false);if(sent){setFinished(true);setRetry(candidate);onUpdated();}}
    }
  }
  async function save(){
    if(running.current||finished||!valid||!changed.length)return;
    running.current=true;setBusy(true);setMessage('');
    const completed:string[]=[];
    let stage:'read'|'append'|'send'='read';
    let activeCode='';
    let awaitingRead=false;
    let mutationAttempted=false;
    let outcome='لم تبدأ الكتابة.';
    try{
      // Re-read every target before any write, then re-read the current head
      // again immediately before each CAS append. Never repeat a failed request.
      for(const [index,{question}] of plan.entries()){
        setMessage(`فحص ${index+1} من ${plan.length} قبل الحفظ: ${question.questionCode}`);
        awaitingRead=true;
        const {question:current}=await questionBankClient.get(question.id);
        awaitingRead=false;
        if(!mounted.current)return;
        if(!unchangedClassificationHead(question,current)||!matchesRevision(question,current))throw new Error('تغيّر سؤال منذ الفحص. لم يبدأ التنفيذ؛ افتح التصنيف مجددًا.');
      }
      setMessage('اكتمل الفحص. جارٍ تجهيز الحفظ...');
      awaitingRead=true;
      const csrf=await getCsrf();
      awaitingRead=false;
      for(const row of changed){
        if(!mounted.current)return;
        const code=row.question.questionCode;
        activeCode=code;
        stage='read';
        outcome=`لم تبدأ كتابة السؤال ${code}.`;
        setMessage(`جارٍ حفظ ${completed.length+1} من ${changed.length}: ${code}`);
        awaitingRead=true;
        const {question:current}=await questionBankClient.get(row.question.id);
        awaitingRead=false;
        if(!mounted.current)return;
        const version=classificationRevision(current,row.skillLinks);
        if(!unchangedClassificationHead(row.question,current)||!matchesRevision(row.question,current)||!version)throw new Error('تغيّر السؤال أو تعذر الحفاظ على محتواه. توقف التنفيذ.');
        let updated=current;
        let expected=current;
        if(!sameQuestionSkillLinks(current.skillLinks,row.skillLinks)){
          outcome=`لم يتأكد حفظ الإصدار للسؤال ${code}. راجع سجل الإصدارات قبل أي محاولة أخرى.`;
          stage='append';
          mutationAttempted=true;
          ({question:updated}=await questionBankClient.appendVersion(current.id,current.currentVersion,version,csrf));
          if(!mounted.current)return;
          expected={...current,currentVersion:current.currentVersion+1,skillLinks:row.skillLinks,
            version:{...current.version,revisionNote:classificationNote}};
          if(!matchesRevision(expected,updated))throw new Error('استجابة الحفظ لا تطابق التصنيف المطلوب. أعد الفحص.');
        }
        outcome=`حُفظ الإصدار للسؤال ${code} ولم يتأكد إرساله للمراجعة. تحقق من حالته دون إنشاء إصدار آخر.`;
        if(updated.workflowStatus==='draft'||updated.workflowStatus==='rejected'){
          setMessage(`جارٍ إرسال ${code} للمراجعة (${completed.length+1} من ${changed.length})`);
          stage='send';mutationAttempted=true;
          setRetry(updated);
          ({question:updated}=await questionBankClient.workflow(updated.id,updated.currentVersion,'pending_review','إرسال التصنيف للمراجعة',csrf));
          if(!mounted.current)return;
        }
        if(!matchesRevision(expected,updated)||updated.workflowStatus!=='pending_review')throw new Error('لم يدخل الإصدار الجديد قائمة المراجعة. أعد الفحص.');
        setRetry(null);completed.push(updated.id);setSaved([...completed]);
      }
      setMessage(`حُفظ ${completed.length} سؤالًا للمراجعة. لا اعتماد تلقائيًا.`);
    }catch(error){
      if(stage!=='read'&&explicitRejection(error)){
        outcome=stage==='append'
          ?`رُفض حفظ الإصدار للسؤال ${activeCode}. ${rejectionHint(error)}`
          :`حُفظ الإصدار للسؤال ${activeCode} لكن رُفض إرسال الإصدار للمراجعة. ${rejectionHint(error,true)}`;
      }
      const reason=stage==='read'?userFacingError(error,'تعذر فحص التصنيف.'):'';
      if(mounted.current)setMessage(`توقف التنفيذ بعد ${completed.length} سؤالًا مؤكدًا. ${outcome} ${reason}`);
    }finally{
      running.current=false;
      if(mounted.current){
        setBusy(false);
        // Only a failed read before the first write may be retried in place.
        if(mutationAttempted||!awaitingRead){setFinished(true);onUpdated();}
      }
    }
  }
  return <dialog ref={dialog} dir="rtl" aria-label="تغيير تصنيف المهارات" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}
    className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-xl overflow-y-auto rounded-2xl border bg-white p-4 shadow-xl backdrop:bg-slate-950/50">
    <h2 className="text-lg font-black">تغيير تصنيف المهارات ({targets.length})</h2>
    <p className="text-xs text-slate-600">التصنيف الجديد يحتاج مراجعة. يبقى الإصدار المعتمد السابق متاحًا للطالب حتى الاعتماد.</p>
    {loading?<p role="status">جاري جلب التصنيف الحالي دون كتابة...</p>:details.length?<fieldset disabled={busy||finished}>
      <QuestionSkillClassificationFields subjectId={details[0].subjectId} skills={skills} value={requested} original={[]} onChange={setRequested}/>
      <ul className="max-h-48 overflow-y-auto rounded-lg border p-2 text-xs space-y-2" aria-label="معاينة التصنيف قبل الحفظ">
        {plan.map(row=><li key={row.question.id}><b>{row.question.questionCode}</b>{needsReview(row.question)&&!saved.includes(row.question.id)&&<span> · إصدار محفوظ لم يُرسل بعد{sameQuestionSkillLinks(row.skillLinks,row.question.skillLinks)?"؛ سيُرسل دون إصدار جديد":""}</span>}<div>الحالي: {label(row.question.skillLinks)}</div><div className="text-indigo-800">المطلوب: {label(row.skillLinks)}</div>{saved.includes(row.question.id)?<span className="text-emerald-700">حُفظ للمراجعة</span>:null}</li>)}
      </ul>
    </fieldset>:null}
    {message?<p role="status" aria-atomic="true" className="my-2 text-sm font-bold">{message}</p>:null}
    <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={onClose} disabled={busy} className="rounded-lg border px-3 py-2">{finished?'إغلاق':'إلغاء'}</button>
      {candidate&&!canResume&&<p className="text-rose-700">تصنيف غير صالح. صحّح المهارات قبل إرسال الإصدار للمراجعة.</p>}
      {candidate&&<button type="button" disabled={busy||!canResume} onClick={()=>void resumeReview()} className="rounded-lg border border-indigo-600 px-3 py-2 text-indigo-700 disabled:opacity-50">تحقّق ثم أعد إرسال الإصدار المحفوظ للمراجعة دون إنشاء نسخة جديدة ({candidate.questionCode})</button>}
      <button type="button" disabled={loading||busy||finished||!valid||!changed.length} onClick={()=>void save()} className="rounded-lg bg-indigo-700 px-3 py-2 font-bold text-white disabled:opacity-50">حفظ التصنيف للمراجعة ({changed.length})</button></div>
  </dialog>;
}
