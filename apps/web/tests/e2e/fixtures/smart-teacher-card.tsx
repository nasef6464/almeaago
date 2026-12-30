import { createRoot } from 'react-dom/client';
import '../../../src/app/styles.css';
import { buildSmartTeacherCardQuestion } from '../../../src/features/assessment/components/results/smartTeacherCardQuestion';
import type { ReviewQuestion } from '../../../src/features/assessment/api/attempt-client';
import { SmartTeacherQuestionCard } from '../../../src/features/ai/components/teaching/SmartTeacherQuestionCard';

const image='data:image/svg+xml;utf8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="150" height="100"><rect width="150" height="100" fill="white"/><path d="M10 90 L75 10 L140 90 Z" stroke="black" fill="none"/></svg>');
const options=[{index:2,text:'$\\frac{٣}{٤}$',assetId:image},{index:0,text:'الخيار صفر',assetId:''},{index:1,text:'الخيار واحد',assetId:''}];
const legacy={questionText:'رسم مستقل $\\sqrt{٩}$',hideQuestionTextFromDisplay:true,imageUrl:image,imageAssetId:'',imageAlt:'رسم السؤال',options:options.map((opt,index)=>({index,text:opt.text,label:String(index+1)})),selectedOptionIndex:0,correctOptionIndex:2};
const base:ReviewQuestion={questionId:'q-1',questionVersion:4,sectionId:'',sortOrder:1,points:1,type:'mcq',videoUrl:'',difficulty:'medium',answered:true,correct:false,timeSpentSeconds:1,markedForReview:false,optionsEmbeddedInImage:false,text:legacy.questionText,passage:'قطعة مستقلة',pathCode:'NAFES',learnerPresentation:{mathDirection:'rtl' as const,optionLabelStyle:'arabic' as const,optionLabels:['ألف','باء','جيم']},options,selectedOptionIndex:0,correctOptionIndex:2,imageUrl:image,imageAssetId:'',imageAlt:legacy.imageAlt};
createRoot(document.getElementById('root')!).render(<main className="max-w-5xl mx-auto space-y-4 p-3 bg-slate-950">
  <section data-testid="separate"><SmartTeacherQuestionCard {...legacy} displayQuestion={buildSmartTeacherCardQuestion(base,'نافس',true)}/></section>
  <section data-testid="combined"><SmartTeacherQuestionCard {...legacy} displayQuestion={buildSmartTeacherCardQuestion({...base,optionsEmbeddedInImage:true,text:'DUPLICATE-STEM'},'نافس',true)}/></section>
  <section data-testid="ungraded"><SmartTeacherQuestionCard {...legacy} displayQuestion={buildSmartTeacherCardQuestion(base,'نافس',false)}/></section>
</main>);
