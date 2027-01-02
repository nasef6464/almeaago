import {useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {CheckpointQuestionContent,type CheckpointDisplayQuestion} from '../../../src/features/learning/components/CheckpointQuestionContent';
import {VideoQuestionOverlay} from '../../../src/features/learning/components/VideoQuestionOverlay';
import {SharedVideoPlayer,type SharedVideoPlayerHandle} from '../../../src/features/learning/components/SharedVideoPlayer';
import {LessonInteractiveQuestionsSection} from '../../../src/features/content/components/LessonInteractiveQuestionsSection';
import type {InteractiveVideoQuestion} from '../../../src/features/content/components/lessonEditorConstants';
import {lessonPreviewGrader,lessonPreviewPlayerQuestions} from '../../../src/features/content/components/lessonStudentPreviewModel';
const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="220" height="140" fill="gray"/></svg>');
const arabic:CheckpointDisplayQuestion={id:'synth-checkpoint',text:'أوجد قيمة العدد 27.',passage:'سياق السؤال',imageUrl:image,options:['$\\frac{1}{2}$','$\\sqrt{17}$','27','32.5'],learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl',numericStyle:'context'}};
const tah:CheckpointDisplayQuestion={...arabic,id:'synth-tah',text:'$5+2=7$',pathCode:'TAH-MATH',options:['1','2','3','4'],learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl',numericStyle:'context',showOptionLabels:false}};
// Bank-pinned rewatch checkpoint with a stem figure and a passage, exactly as
// the picker creates it: no answer key travels with the question, so the
// author preview grader must answer ungraded while a graded student failure
// on the same checkpoint rewinds to rewatchTimestamp.
const {id:_arabicId,...rewatchInlineQuestion}=arabic;
const rewatchItem:InteractiveVideoQuestion={id:'synth-rewatch',timestamp:6,rewatchTimestamp:2,actionOnFail:'rewatch',mustPass:true,sourceQuestionId:'pinned',sourceQuestionVersion:7,inlineQuestion:rewatchInlineQuestion};
function RewatchPlayer({mode,onAnswered}:{mode:'author'|'student';onAnswered:(mode:'author'|'student',id:string,correct:boolean)=>void}){
 const playerRef=useRef<SharedVideoPlayerHandle|null>(null);
 const [time,setTime]=useState(0);
 const questions=useMemo(()=>lessonPreviewPlayerQuestions([rewatchItem]),[]);
 // Author preview uses the real editor grader (keyless bank question ->
 // ungraded). The student branch stands in for the server grader returning a
 // graded, incomplete failure; it carries no key either.
 const gradeQuestion=useMemo(()=>mode==='author'
   ? lessonPreviewGrader([rewatchItem])
   : async()=>({correct:false,completed:false}),[mode]);
 return <div>
  <button onClick={()=>{playerRef.current?.seek(6.2);playerRef.current?.play();}}>الذهاب لنقطة سؤال إعادة المشاهدة</button>
  <output data-testid="rewatch-time">{time.toFixed(1)}</output>
  <SharedVideoPlayer ref={playerRef} url="/tests/e2e/fixtures/course-player-qa.webm" title="إعادة المشاهدة" interactiveQuestions={questions} gradeQuestion={gradeQuestion} onTimeUpdate={seconds=>setTime(seconds)} onQuestionAnswered={(id,correct)=>onAnswered(mode,id,correct)}/>
 </div>;
}
function App(){
 const [q,setQ]=useState(arabic);
 const [overlay,setOverlay]=useState(false);
 const [items,setItems]=useState<InteractiveVideoQuestion[]>([]);
 const [rewatchMode,setRewatchMode]=useState<'author'|'student'|null>(null);
 const [answered,setAnswered]=useState<string[]>([]);
 const ref=useRef<SharedVideoPlayerHandle|null>(null);
 const item={id:q.id,timestamp:25,rewatchTimestamp:2,actionOnFail:'rewatch' as const,mustPass:false,sourceQuestionId:'pinned',sourceQuestionVersion:7,inlineQuestion:q};
 return <main className="mx-auto max-w-5xl p-2">
 <button onClick={()=>setQ(v=>v===arabic?tah:arabic)}>تبديل المسار</button>
 <button onClick={()=>setOverlay(v=>!v)}>فتح الطالب</button>
 <button onClick={()=>setRewatchMode('author')}>فتح إعادة المشاهدة كمعاينة مؤلف</button>
 <button onClick={()=>setRewatchMode('student')}>فتح إعادة المشاهدة كطالب</button>
 <article data-testid="video-preview"><CheckpointQuestionContent question={q}/></article>
 <article data-testid="video-editor"><LessonInteractiveQuestionsSection pathId="p" subjectId="s" canMutate={false} videoUrl="" previewVideoTime={0} previewPlayerRef={ref} interactiveQuestions={[item,...items]} setInteractiveQuestions={setItems} showQuestionPicker={false} setShowQuestionPicker={()=>{}} onUpdateQuestion={()=>{}} onRemoveQuestion={()=>{}}/></article>
 {overlay?<div className="relative min-h-[700px]" data-testid="video-student"><VideoQuestionOverlay activeQuestion={{...q,timestamp:25,mustPass:false}} selectedOptionIndex={null} feedback={null} handleSelectOption={()=>{}} handleSkip={()=>setOverlay(false)}/></div>:null}
 {rewatchMode?<article data-testid="video-rewatch">
   <output data-testid="rewatch-answered">{answered.join(',')}</output>
   <RewatchPlayer key={rewatchMode} mode={rewatchMode} onAnswered={(mode,id,correct)=>setAnswered(previous=>[...previous,`${mode}:${id}:${correct}`])}/>
 </article>:null}
 </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
