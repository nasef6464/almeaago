import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {QuestionReviewContent} from '../../../src/features/questionbank/components/QuestionReviewContent';
import type {QuestionSummary} from '../../../src/features/questionbank/api/questionbank-client';
const image = 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="110" height="40"><rect width="100" height="35" fill="gray"/></svg>');
function row(id:string,text:string,english:boolean,picture=false):QuestionSummary{
 return {id,questionCode:id,currentVersion:1,workflowStatus:'approved',ownerType:'platform',ownerId:'',pathId:'p',subjectId:'s',assignedTeacherId:'',type:'mcq',difficulty:'easy',examType:'',source:'synthetic',year:null,hasImage:picture,hasVideo:false,hasExplanation:false,text,imageUrl:picture?image:undefined,learnerPresentation:{optionLabelStyle:english?'latin':'arabic',mathDirection:english?'ltr':'rtl'},options:[0,1,2,3].map(i=>({index:i,text:String(i+1),assetId:''})),mainSkillId:'',skillIds:[],updatedAt:''};
}
const eng=row('eng','Find the value of x.',true);const ara=row('ara','أوجد العدد.',false);const pic=row('pic','',false,true);
// English rows whose stem is only math or numbers: the stem has no Latin word,
// so the row's own language must decide the reading order.
const numEng=row('num-eng','\\( 5 \\times 3 = 15 \\)',true);const numAra=row('num-ara','\\( ٥ \\times ٣ = ١٥ \\)',false);
function App(){const [switchPic,setSwitchPic]=useState(false);return <main style={{width:'min(860px,100%)',margin:'auto'}}>
<button onClick={()=>setSwitchPic(x=>!x)}>Switch</button>
<article data-testid="english"><QuestionReviewContent row={eng} pathDescriptor="GAT" onZoom={()=>{}}/></article>
<article data-testid="arabic"><QuestionReviewContent row={ara} pathDescriptor="QUDRAT" onZoom={()=>{}}/></article>
<article data-testid="image-only"><QuestionReviewContent row={pic} pathDescriptor="QUDRAT" onZoom={()=>{}}/></article>
<article data-testid="numeric-english"><QuestionReviewContent row={numEng} pathDescriptor="GAT" onZoom={()=>{}}/></article>
<article data-testid="numeric-arabic"><QuestionReviewContent row={numAra} pathDescriptor="QUDRAT" onZoom={()=>{}}/></article>
<article data-testid="switch"><QuestionReviewContent row={switchPic?pic:eng} pathDescriptor={switchPic?'QUDRAT':'GAT'} onZoom={()=>{}}/></article>
</main>}
createRoot(document.getElementById('root')!).render(<App/>)
