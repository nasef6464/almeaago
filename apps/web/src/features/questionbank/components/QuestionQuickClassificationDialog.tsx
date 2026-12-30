import {useLayoutEffect,useRef,useState} from 'react';
import type {TaxonomySkill} from '../../content/api/content-types';
import {questionBankClient,type QuestionDetail,type QuestionSkillLink,type QuestionSummary} from '../api/questionbank-client';
import {classificationRevision,sameClassificationHead,unchangedClassificationHead,validClassificationSelection} from '../utils/questionClassificationRevision';
import {replacePrimarySkillLinks,sameQuestionSkillLinks,validQuestionSkillLinks} from '../utils/questionSkillClassification';
import {QuestionSkillClassificationFields} from './QuestionSkillClassificationFields';
import {userFacingError} from '../../../shared/api/http';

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
  const changed=plan.filter(row=>!sameQuestionSkillLinks(row.question.skillLinks,row.skillLinks));
  const valid=details.length===targets.length&&plan.every(row=>validQuestionSkillLinks(row.question.subjectId,row.skillLinks,skills));
  const label=(links:QuestionSkillLink[])=>links.map(link=>skills.find(skill=>skill.id===link.skillId)?.name??link.skillId).join('، ');
  async function save(){
    if(running.current||finished||!valid||!changed.length)return;
    running.current=true;setBusy(true);setMessage('');
    const completed:string[]=[];
    let outcome='لم تبدأ الكتابة.';
    try{
      // Re-read every target before any write, then re-read the current head
      // again immediately before each CAS append. Never repeat a failed request.
      for(const [index,{question}] of plan.entries()){
        setMessage(`فحص ${index+1} من ${plan.length} قبل الحفظ: ${question.questionCode}`);
        const {question:current}=await questionBankClient.get(question.id);
        if(!mounted.current)return;
        if(!unchangedClassificationHead(question,current))throw new Error('تغيّر سؤال منذ الفحص. لم يبدأ التنفيذ؛ افتح التصنيف مجددًا.');
      }
      setMessage('اكتمل الفحص. جارٍ تجهيز الحفظ...');
      const csrf=await getCsrf();
      for(const row of changed){
        if(!mounted.current)return;
        const code=row.question.questionCode;
        outcome=`لم تبدأ كتابة السؤال ${code}.`;
        setMessage(`جارٍ حفظ ${completed.length+1} من ${changed.length}: ${code}`);
        const {question:current}=await questionBankClient.get(row.question.id);
        if(!mounted.current)return;
        const version=classificationRevision(current,row.skillLinks);
        if(!unchangedClassificationHead(row.question,current)||!version)throw new Error('تغيّر السؤال أو تعذر الحفاظ على محتواه. توقف التنفيذ.');
        outcome=`لم يتأكد حفظ الإصدار للسؤال ${code}. راجع سجل الإصدارات قبل أي محاولة أخرى.`;
        let {question:updated}=await questionBankClient.appendVersion(current.id,current.currentVersion,version,csrf);
        if(!mounted.current)return;
        if(updated.id!==current.id||updated.currentVersion!==current.currentVersion+1||updated.pathId!==current.pathId||updated.subjectId!==current.subjectId||!sameQuestionSkillLinks(updated.skillLinks,row.skillLinks))throw new Error('استجابة الحفظ لا تطابق التصنيف المطلوب. أعد الفحص.');
        outcome=`حُفظ الإصدار للسؤال ${code} ولم يتأكد إرساله للمراجعة. تحقق من حالته دون إنشاء إصدار آخر.`;
        if(updated.workflowStatus==='draft'||updated.workflowStatus==='rejected'){
          setMessage(`جارٍ إرسال ${code} للمراجعة (${completed.length+1} من ${changed.length})`);
          ({question:updated}=await questionBankClient.workflow(updated.id,updated.currentVersion,'pending_review','إرسال التصنيف للمراجعة',csrf));
          if(!mounted.current)return;
        }
        if(updated.id!==current.id||updated.currentVersion!==current.currentVersion+1||updated.workflowStatus!=='pending_review')throw new Error('لم يدخل الإصدار الجديد قائمة المراجعة. أعد الفحص.');
        completed.push(updated.questionCode);setSaved([...completed]);
      }
      setMessage(`حُفظ ${completed.length} سؤالًا للمراجعة. لا اعتماد تلقائيًا.`);
    }catch(error){
      if(mounted.current)setMessage(`توقف التنفيذ بعد ${completed.length} سؤالًا مؤكدًا. ${outcome} ${userFacingError(error,'تعذر حفظ التصنيف.')}`);
    }finally{
      running.current=false;
      if(mounted.current){setFinished(true);setBusy(false);onUpdated();}
    }
  }
  return <dialog ref={dialog} dir="rtl" aria-label="تغيير تصنيف المهارات" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}
    className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-xl overflow-y-auto rounded-2xl border bg-white p-4 shadow-xl backdrop:bg-slate-950/50">
    <h2 className="text-lg font-black">تغيير تصنيف المهارات ({targets.length})</h2>
    <p className="text-xs text-slate-600">التصنيف الجديد يحتاج مراجعة. يبقى الإصدار المعتمد السابق متاحًا للطالب حتى الاعتماد.</p>
    {loading?<p role="status">جاري جلب التصنيف الحالي دون كتابة...</p>:details.length?<fieldset disabled={busy||finished}>
      <QuestionSkillClassificationFields subjectId={details[0].subjectId} skills={skills} value={requested} original={[]} onChange={setRequested}/>
      <ul className="max-h-48 overflow-y-auto rounded-lg border p-2 text-xs space-y-2" aria-label="معاينة التصنيف قبل الحفظ">
        {plan.map(row=><li key={row.question.id}><b>{row.question.questionCode}</b><div>الحالي: {label(row.question.skillLinks)}</div><div className="text-indigo-800">المطلوب: {label(row.skillLinks)}</div>{saved.includes(row.question.questionCode)?<span className="text-emerald-700">حُفظ للمراجعة</span>:null}</li>)}
      </ul>
    </fieldset>:null}
    {message?<p role="status" aria-atomic="true" className="my-2 text-sm font-bold">{message}</p>:null}
    <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={onClose} disabled={busy} className="rounded-lg border px-3 py-2">{finished?'إغلاق':'إلغاء'}</button>
      <button type="button" disabled={loading||busy||finished||!valid||!changed.length} onClick={()=>void save()} className="rounded-lg bg-indigo-700 px-3 py-2 font-bold text-white disabled:opacity-50">حفظ التصنيف للمراجعة ({changed.length})</button></div>
  </dialog>;
}
