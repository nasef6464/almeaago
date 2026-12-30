import {CheckCircle2,Clock3,Loader2,Send} from 'lucide-react';
import {useEffect,useMemo,useState} from 'react';
import {useNavigate,useParams} from 'react-router-dom';
import {assessmentSessionClient} from '../api/assessment-session-client';
import type {PublicAttempt} from '../api/assessment-session-client';
import type {AttemptQuestion,Result} from '../api/attempt-client';
import {QuestionAssetImage} from '../../learning/components/QuestionAssetImage';
import {AutomaticChoiceGrid} from '../../../shared/components/AutomaticChoiceGrid';
import {QuestionStemLayout} from '../../../shared/components/QuestionStemLayout';
import {ChoiceArtwork} from '../../learning/components/ChoiceArtwork';
import {QuestionImageZoomModal} from '../components/QuestionImageZoomModal';
import {QuestionRichContent} from '../../../shared/components/QuestionRichContent';
import {assessmentOptionLabel,pathPresentation,showOptionLabels,showOptionText,stripDuplicateOptionLabel} from '../questionPresentation';

function stableKey(storage:Storage,key:string){let v=storage.getItem(key);if(!v){v=crypto.randomUUID()+crypto.randomUUID();storage.setItem(key,v)}return v}
const pendingStarts = new Map<string, ReturnType<typeof assessmentSessionClient.publicStart>>();
function startOnce(code:string,participant:string,start:string){
 const key=JSON.stringify([code,participant,start]);
 const pending=pendingStarts.get(key);if(pending)return pending;
 const request=assessmentSessionClient.publicStart(code,participant,start);
 pendingStarts.set(key,request);
 const remove=()=>{if(pendingStarts.get(key)===request)pendingStarts.delete(key)};
 void request.then(remove,remove);
 return request;
}

function PublicQuestion({title,question,number,selected,onSelect}:{title:string;question:AttemptQuestion;number:number;selected:number|undefined;onSelect(index:number):void}) {
 const [zoomImage,setZoomImage]=useState<string|null>(null);
 const text=question.text?.trim()||'';
 const imageURL=question.imageUrl || (/^image:/i.test(text) ? text.replace(/^image:/i,'').trim() : /^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg)(\?.*)?$/i.test(text) ? text : text.match(/<img\s+[^>]*src=["']([^"']+)["']/i)?.[1] || text.match(/!\[.*?\]\((https?:\/\/[^\s)]+)\)/i)?.[1] || '');
 const image=Boolean(imageURL||question.imageAssetId);
  const imageEmbeddedOptions=question.optionsEmbeddedInImage;
  // The barcode payload carries the path code: apply the same convention the
  // signed-in attempt screen uses instead of the stored legacy values.
  const presentation=pathPresentation(question.learnerPresentation,question.pathCode);
  const showNumber=question.learnerPresentation?.showQuestionNumber!==false;
  const choicesShowText=!imageEmbeddedOptions && showOptionText(question.learnerPresentation,false);
  const hasChoiceImages=!imageEmbeddedOptions && question.options.some(option=>Boolean(option.imageUrl||option.assetId));
  return <article className="rounded-3xl border bg-white p-5 shadow-sm">
   <QuestionStemLayout text={showNumber || !imageEmbeddedOptions ? <h2 className="font-black leading-8">{showNumber ? `${question.learnerPresentation?.questionNumber || number}. ` : ''}{!imageEmbeddedOptions ? <QuestionRichContent value={question.text||'سؤال نصي'} mathDirection={presentation?.mathDirection}/> : ''}</h2> : null} figure={image ? <QuestionAssetImage assetId={imageURL||question.imageAssetId} alt={question.imageAlt||'صورة السؤال'} onZoom={setZoomImage}/> : null}/>
   {!imageEmbeddedOptions && question.passage ? <QuestionRichContent as="div" className="mt-3 whitespace-pre-wrap" value={question.passage} mathDirection={presentation?.mathDirection}/> : null}
   <AutomaticChoiceGrid stemText={!imageEmbeddedOptions ? question.text : null} className="mt-4 gap-3 text-sm" count={question.options.length}
     changeKey={JSON.stringify([question.id,question.version,choicesShowText,question.options])}
     hasImages={hasChoiceImages} separatesStemArtwork={image && hasChoiceImages}>
    {question.options.map((option,index)=>{
      const isSelected=selected===option.index;
      const label=assessmentOptionLabel(title,question,option,index);
      return <div key={option.index} className={`relative rounded-xl border ${hasChoiceImages?'choice-artwork-tile p-2':'flex'} ${isSelected?'border-indigo-500 bg-indigo-50':''}`}>
        <button type="button" aria-pressed={isSelected} aria-label={option.imageUrl||option.assetId ? `${label} ${option.text || ''} صورة الخيار ${label}` : undefined} onClick={()=>onSelect(option.index)} className={`min-w-0 flex-1 rounded-xl text-right font-bold ${hasChoiceImages?'choice-stretched-select p-1.5':'p-3'}`}>
          {showOptionLabels(question.learnerPresentation,imageEmbeddedOptions) ? <span>{label}</span> : null}
          {choicesShowText&&option.text ? <QuestionRichContent className="choice-fit-text mr-1" value={stripDuplicateOptionLabel(option.text,label,Boolean(option.imageUrl||option.assetId), showOptionLabels(question.learnerPresentation, imageEmbeddedOptions))} mathDirection={presentation?.mathDirection}/> : null}
        </button>
        {hasChoiceImages ? <ChoiceArtwork asset={option.imageUrl||option.assetId} alt={`صورة الخيار ${label}`} onZoom={setZoomImage}/> : null}
      </div>;
    })}
  </AutomaticChoiceGrid>
  <QuestionImageZoomModal imageUrl={zoomImage} onClose={()=>setZoomImage(null)}/>
 </article>;
}

export function PublicBarcodeAssessmentPage(){
 const {code='',slug=''}=useParams();
 const resolvedCode=code||slug;
 // The original PIN navigation reloads the assessment; a SPA code change must do the same.
 return <PublicBarcodeAssessmentForCode key={resolvedCode} code={resolvedCode}/>;
}

function PublicBarcodeAssessmentForCode({code}:{code:string}){
 const navigate=useNavigate();const[inputCode,setInputCode]=useState('');const[attempt,setAttempt]=useState<PublicAttempt|null>(null);const[answers,setAnswers]=useState<Record<string,number>>({});const[name,setName]=useState('');const[school,setSchool]=useState('');const[classroom,setClassroom]=useState('');const[contact,setContact]=useState('');const[result,setResult]=useState<Result|null>(null);const[resultVisible,setResultVisible]=useState(true);const[error,setError]=useState('');const[busy,setBusy]=useState(Boolean(code));const[startedAt]=useState(()=>Date.now());
 useEffect(()=>{if(!code)return;let active=true;const participant=stableKey(localStorage,'almeaa:public-participant');const start=stableKey(sessionStorage,'almeaa:public-start:'+code);setBusy(true);setError('');startOnce(code,participant,start).then(x=>{if(active)setAttempt(x.attempt)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'هذا الاختبار غير متاح الآن')}).finally(()=>{if(active)setBusy(false)});return()=>{active=false}},[code]);
 const answered=useMemo(()=>Object.keys(answers).length,[answers]);
 async function submit(){if(!attempt||name.trim().length<2){setError('اكتب اسمك أولًا.');return}if(attempt.requireAnswerBeforeNext&&answered<attempt.questions.length){setError('أجب عن كل الأسئلة قبل الإرسال.');return}setBusy(true);setError('');try{const participant=stableKey(localStorage,'almeaa:public-participant');const submission=stableKey(sessionStorage,'almeaa:public-submit:'+attempt.id);const out=await assessmentSessionClient.publicSubmit(code,{participantKey:participant,publicAttemptId:attempt.id,submissionKey:submission,participantName:name,schoolName:school,classroomName:classroom,contact,timeSpentSeconds:Math.max(0,Math.floor((Date.now()-startedAt)/1000)),answers:attempt.questions.map(q=>({questionId:q.id,selectedOptionIndex:answers[q.id]??null}))});setResultVisible(out.resultVisible);setResult(out.result??null);window.scrollTo({top:0})}catch(e){setError(e instanceof Error?e.message:'تعذر إرسال الاختبار')}finally{setBusy(false)}}
 if(!code)return <main dir="rtl" className="mx-auto max-w-lg p-6"><section className="rounded-3xl border bg-white p-7 text-center shadow-sm"><h1 className="text-2xl font-black">اختبار باركود / عام</h1><p className="mt-2 text-sm text-gray-500">أدخل رمز الجلسة الموجود مع الرابط أو الباركود.</p><input aria-label="رمز الاختبار" value={inputCode} onChange={e=>setInputCode(e.target.value)} className="mt-5 w-full rounded-xl border p-3 text-center font-mono font-black tracking-wider"/><button onClick={()=>navigate('/barcode-test/'+encodeURIComponent(inputCode.trim()))} disabled={!inputCode.trim()} className="mt-3 w-full rounded-xl bg-indigo-600 p-3 font-black text-white disabled:opacity-40">فتح الاختبار</button></section></main>;
 if(busy&&!attempt&&!result)return <main className="p-10 text-center font-black">جاري تجهيز الاختبار...</main>;
 if(error&&!attempt)return <main className="p-10 text-center font-black text-rose-700">{error}</main>;
 if(result||(!resultVisible&&attempt?.status!=='expired'))return <main dir="rtl" className="mx-auto max-w-xl p-5"><section className="rounded-3xl border bg-white p-8 text-center shadow-sm"><CheckCircle2 className="mx-auto text-emerald-600" size={48}/><h1 className="mt-3 text-2xl font-black">تم إرسال الاختبار</h1>{resultVisible&&result?<><div className="mt-5 text-5xl font-black">{result.score.toFixed(1)}%</div><p className="mt-3 font-bold">{result.correctAnswers} صحيحة · {result.wrongAnswers} خاطئة · {result.unanswered} بدون إجابة</p></>:<p className="mt-4 font-bold text-gray-500">تم حفظ مشاركتك. النتيجة غير معروضة لهذه الجلسة.</p>}</section></main>;
 if(!attempt)return null;
 return <main dir="rtl" className="mx-auto max-w-4xl space-y-4 overflow-x-hidden p-4"><header className="rounded-3xl bg-slate-950 p-5 text-white"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-black text-cyan-300">PUBLIC ASSESSMENT</p><h1 className="mt-1 text-2xl font-black">{attempt.title}</h1><p className="mt-1 text-sm text-slate-300">المحاولة {attempt.attemptNumber} · {attempt.questions.length} سؤال</p></div>{attempt.expiresAt?<Clock3 size={24}/>:null}</div></header><section className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2"><label className="space-y-1"><span className="text-xs font-black text-gray-600">الاسم *</span><input aria-label="اسم المشارك" value={name} onChange={e=>setName(e.target.value)} className="w-full rounded-xl border p-2.5"/></label><label className="space-y-1"><span className="text-xs font-black text-gray-600">المدرسة</span><input aria-label="المدرسة" value={school} onChange={e=>setSchool(e.target.value)} className="w-full rounded-xl border p-2.5"/></label><label className="space-y-1"><span className="text-xs font-black text-gray-600">الفصل</span><input aria-label="الفصل" value={classroom} onChange={e=>setClassroom(e.target.value)} className="w-full rounded-xl border p-2.5"/></label><label className="space-y-1"><span className="text-xs font-black text-gray-600">تواصل اختياري</span><input aria-label="وسيلة التواصل" value={contact} onChange={e=>setContact(e.target.value)} className="w-full rounded-xl border p-2.5"/></label></section>{error?<div className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{error}</div>:null}{attempt.showProgressBar?<div className="rounded-2xl border bg-white p-3"><div className="mb-2 text-xs font-black text-gray-500">التقدم {answered} / {attempt.questions.length}</div><div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full bg-cyan-500" style={{width:`${attempt.questions.length?Math.round(100*answered/attempt.questions.length):0}%`}}/></div></div>:null}<section className="space-y-4">{attempt.questions.map((q,i)=><PublicQuestion title={attempt.title} key={q.id} question={q} number={i+1} selected={answers[q.id]} onSelect={index=>setAnswers(v=>({...v,[q.id]:index}))}/>)}</section><button disabled={busy} onClick={()=>void submit()} className="sticky bottom-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 p-3.5 font-black text-white shadow-lg disabled:opacity-50">{busy?<Loader2 className="animate-spin" size={18}/>:<Send size={18}/>}إرسال الاختبار</button></main>
}
