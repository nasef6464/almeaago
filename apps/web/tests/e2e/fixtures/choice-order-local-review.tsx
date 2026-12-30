import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {QuestionReviewContent} from '../../../src/features/questionbank/components/QuestionReviewContent';
import {ClassroomQuestionContent} from '../../../src/features/classroom/components/ClassroomQuestionContent';
import {ClassroomLiveQuestionSection} from '../../../src/features/classroom/components/session/ClassroomLiveQuestionSection';
import type {ClassroomLiveQuestion} from '../../../src/features/classroom/api/classroom-types';
import {MathPhysicsToolbar} from '../../../src/features/questionbank/components/MathPhysicsToolbar';
import {pathPresentation} from '../../../src/shared/questionPresentation';
import {AttemptQuestionCard} from '../../../src/features/assessment/components/attempt/AttemptQuestionCard';
import type {Attempt} from '../../../src/features/assessment/api/attempt-client';
import {ReviewLibraryChoices} from '../../../src/features/learning/components/ReviewLibraryChoices';
import type {ReviewQuestion} from '../../../src/features/learning/api/review-mastery-client';
import type {QuestionSummary} from '../../../src/features/questionbank/api/questionbank-client';
const image = 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="110" height="40"><rect width="100" height="35" fill="gray"/></svg>');
function row(id:string,text:string,english:boolean,picture=false):QuestionSummary{
 return {id,questionCode:id,currentVersion:1,workflowStatus:'approved',ownerType:'platform',ownerId:'',pathId:'p',subjectId:'s',assignedTeacherId:'',type:'mcq',difficulty:'easy',examType:'',source:'synthetic',year:null,hasImage:picture,hasVideo:false,hasExplanation:false,text,imageUrl:picture?image:undefined,learnerPresentation:{optionLabelStyle:english?'latin':'arabic',mathDirection:english?'ltr':'rtl'},options:[0,1,2,3].map(i=>({index:i,text:String(i+1),assetId:''})),mainSkillId:'',skillIds:[],updatedAt:''};
}
const eng=row('eng','Find the value of x.',true);const ara=row('ara','أوجد العدد.',false);const pic=row('pic','',false,true);
// English rows whose stem is only math or numbers: the stem has no Latin word,
// so the row's own language must decide the reading order.
const numEng=row('num-eng','\\( 5 \\times 3 = 15 \\)',true);const numAra=row('num-ara','\\( ٥ \\times ٣ = ١٥ \\)',false);
const digitRow={...row('arabic-digits','أوجد قيمة $2^{6}$ إذا كان العدد 3.8 والرمز H2O',false),options:[{index:0,text:'$\\frac{1}{27}$',assetId:''},{index:1,text:'27',assetId:''},{index:2,text:'32.5',assetId:''},{index:3,text:'$\\sqrt{17}$',assetId:''}]};
const mixedTahsili=row('mixed-tah','أوجد القيمة: \\( 5+3=8 \\)',false);
const mixedAttempt={id:'mixed',version:1,text:mixedTahsili.text,pathCode:'TAH-MATH',optionsEmbeddedInImage:false,options:mixedTahsili.options,learnerPresentation:mixedTahsili.learnerPresentation} as Attempt['questions'][number];
const live={ordinal:0,questionId:'mixed',questionVersion:1,text:mixedTahsili.text,pathCode:'TAH-MATH',optionsEmbeddedInImage:false,options:mixedTahsili.options,learnerPresentation:mixedTahsili.learnerPresentation,imageAssetId:'',imageAlt:'',difficulty:'easy',revealed:false,correctOptionIndex:null,explanation:'',selectedOptionIndex:null} as ClassroomLiveQuestion;
const savedReview={...mixedAttempt,options:mixedTahsili.options} as unknown as ReviewQuestion;
function App(){const [switchPic,setSwitchPic]=useState(false);return <main style={{width:'min(860px,100%)',margin:'auto'}}>
<button onClick={()=>setSwitchPic(x=>!x)}>Switch</button>
<article data-testid="english"><QuestionReviewContent row={eng} pathDescriptor="GAT" onZoom={()=>{}}/></article>
<article data-testid="arabic"><QuestionReviewContent row={ara} pathDescriptor="QUDRAT" onZoom={()=>{}}/></article>
<article data-testid="image-only"><QuestionReviewContent row={pic} pathDescriptor="QUDRAT" onZoom={()=>{}}/></article>
<article data-testid="numeric-english"><QuestionReviewContent row={numEng} pathDescriptor="GAT" onZoom={()=>{}}/></article>
<article data-testid="arabic-digits"><QuestionReviewContent row={digitRow} pathDescriptor="QDR-QNT" onZoom={()=>{}}/></article>
<article data-testid="numeric-arabic"><QuestionReviewContent row={numAra} pathDescriptor="QUDRAT" onZoom={()=>{}}/></article>
<article data-testid="classroom-student"><ClassroomQuestionContent question={live} action="" disabled={false} answer={()=>{}}/></article>
<article data-testid="classroom-teacher"><ClassroomLiveQuestionSection activeQuestion={live} activeAggregate={undefined} joinedCount={2}/></article>
<article data-testid="tahsili-editor"><MathPhysicsToolbar onInsertSnippet={()=>{}} onOpenFormula={()=>{}} previewText={mixedTahsili.text!} previewOptions={mixedTahsili.options!.map(x=>x.text)} previewPresentation={pathPresentation(mixedTahsili.learnerPresentation,"TAH-MATH")} previewOptionsEmbedded={false} previewPersistedOptionCount={4} previewRequired/></article>
<article data-testid="tahsili-math-only"><QuestionReviewContent row={numAra} pathDescriptor="TAH-MATH" onZoom={()=>{}}/></article>
<article data-testid="tahsili-mixed"><QuestionReviewContent row={mixedTahsili} pathDescriptor="TAH-MATH" onZoom={()=>{}}/></article>
<article data-testid="tahsili-attempt"><AttemptQuestionCard attempt={{id:'mixed',title:'اختبار تحصيلي'} as Attempt} question={mixedAttempt} saved={undefined} isNightMode={false} hasImage={false} resolvedImageUrl={null} imageEmbeddedOptions={false} draftChoice={null} savingAnswer={false} busy={false} onChoose={()=>{}} onZoomImage={()=>{}}/></article>
<article data-testid="tahsili-library"><ReviewLibraryChoices question={savedReview} pathCode="TAH-MATH" hasImages={false} showAnswer={false} onZoom={()=>{}}/></article>
<article data-testid="switch"><QuestionReviewContent row={switchPic?pic:eng} pathDescriptor={switchPic?'QUDRAT':'GAT'} onZoom={()=>{}}/></article>
</main>}
createRoot(document.getElementById('root')!).render(<App/>)
