import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {ClassroomQuestionContent} from '../../../src/features/classroom/components/ClassroomQuestionContent';
import {ClassroomLiveQuestionSection} from '../../../src/features/classroom/components/session/ClassroomLiveQuestionSection';
import type {ClassroomLiveQuestion,ClassroomQuestionAggregate} from '../../../src/features/classroom/api/classroom-types';
const img='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="220" height="140" fill="gray"/></svg>');
const seed:ClassroomLiveQuestion={ordinal:0,questionId:'synth-1',questionVersion:7,pathCode:'QDR-QNT',text:'أوجد العدد 27',passage:'قطعة مستقلة',imageAssetId:img,imageAlt:'رسم الاختبار',learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl',numericStyle:'context',showOptionText:true},optionsEmbeddedInImage:false,options:[{index:3,text:'$\\sqrt{17}$',assetId:img},{index:1,text:'27',assetId:''}],difficulty:'medium',revealed:false,correctOptionIndex:null,explanation:'شرح لا يظهر قبل الكشف',selectedOptionIndex:null};
const aggregate:ClassroomQuestionAggregate={ordinal:0,questionId:'synth-1',responseCount:7,correctCount:4,distribution:{'3':3,'1':4}};
function App(){
 const [embedded,setEmbedded]=useState(false),[hidden,setHidden]=useState(false),[revealed,setRevealed]=useState(false),[selected,setSelected]=useState<number|null>(null);
 const q={...seed,optionsEmbeddedInImage:embedded,learnerPresentation:{...seed.learnerPresentation,showOptionText:!hidden},selectedOptionIndex:selected,revealed,correctOptionIndex:revealed?1:null};
 return <main className="mx-auto max-w-5xl p-2 space-y-4" dir="rtl"><button onClick={()=>setEmbedded(v=>!v)}>تبديل المضمن</button><button onClick={()=>setHidden(v=>!v)}>تبديل النص</button><button onClick={()=>setRevealed(v=>!v)}>كشف الحل</button><output data-testid="selected">{selected??'لا شيء'}</output><article data-testid="teacher"><ClassroomLiveQuestionSection activeQuestion={q} activeAggregate={aggregate} joinedCount={9}/></article><article data-testid="learner"><ClassroomQuestionContent question={q} action="" disabled={false} answer={setSelected}/></article></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
