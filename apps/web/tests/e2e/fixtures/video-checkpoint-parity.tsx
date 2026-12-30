import {useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {CheckpointQuestionContent,type CheckpointDisplayQuestion} from '../../../src/features/learning/components/CheckpointQuestionContent';
import {VideoQuestionOverlay} from '../../../src/features/learning/components/VideoQuestionOverlay';
import {LessonInteractiveQuestionsSection} from '../../../src/features/content/components/LessonInteractiveQuestionsSection';
import type {InteractiveVideoQuestion} from '../../../src/features/content/components/lessonEditorConstants';
import type {SharedVideoPlayerHandle} from '../../../src/features/learning/components/SharedVideoPlayer';
const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="220" height="140" fill="gray"/></svg>');
const arabic:CheckpointDisplayQuestion={id:'synth-checkpoint',text:'أوجد قيمة العدد 27.',passage:'سياق السؤال',imageUrl:image,options:['$\\frac{1}{2}$','$\\sqrt{17}$','27','32.5'],learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl',numericStyle:'context'}};
const tah:CheckpointDisplayQuestion={...arabic,id:'synth-tah',text:'$5+2=7$',pathCode:'TAH-MATH',options:['1','2','3','4'],learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl',numericStyle:'context',showOptionLabels:false}};
function App(){
 const [q,setQ]=useState(arabic);
 const [overlay,setOverlay]=useState(false);
 const [items,setItems]=useState<InteractiveVideoQuestion[]>([]);
 const ref=useRef<SharedVideoPlayerHandle|null>(null);
 const item={id:q.id,timestamp:25,rewatchTimestamp:0,actionOnFail:'continue' as const,mustPass:false,sourceQuestionId:'pinned',sourceQuestionVersion:7,inlineQuestion:q};
 return <main className="mx-auto max-w-5xl p-2">
 <button onClick={()=>setQ(v=>v===arabic?tah:arabic)}>تبديل المسار</button>
 <button onClick={()=>setOverlay(v=>!v)}>فتح الطالب</button>
 <article data-testid="video-preview"><CheckpointQuestionContent question={q}/></article>
 <article data-testid="video-editor"><LessonInteractiveQuestionsSection pathId="p" subjectId="s" canMutate={false} videoUrl="" previewVideoTime={0} previewPlayerRef={ref} interactiveQuestions={[item,...items]} setInteractiveQuestions={setItems} showQuestionPicker={false} setShowQuestionPicker={()=>{}} onUpdateQuestion={()=>{}} onRemoveQuestion={()=>{}}/></article>
 {overlay?<div className="relative min-h-[700px]" data-testid="video-student"><VideoQuestionOverlay activeQuestion={{...q,timestamp:25,mustPass:false}} selectedOptionIndex={null} feedback={null} handleSelectOption={()=>{}} handleSkip={()=>setOverlay(false)}/></div>:null}
 </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
