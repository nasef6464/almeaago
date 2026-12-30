import type { GeneratedQuestion } from '../../ai/api/ai-client';
import type { TaxonomyFull } from '../../content/api/content-types';
import type { QuestionCreateState } from '../questionCreate';
import { createEmptyQuestionState } from './questionCreateBuilder';
import { resolveQuestionPresentationDefaults } from './questionPresentationDefaults';

export type GeneratedQuestionHandoff = {
  actorId:string; pathId:string; subjectId:string; mainId:string; subId:string; questionCode:string;
  question:GeneratedQuestion; provider:string; model:string;
};

// Navigation state is an untrusted draft, never authorization or an approved question.
export function resolveGeneratedQuestionHandoff(input:GeneratedQuestionHandoff, actorId:string, taxonomy:TaxonomyFull):QuestionCreateState|null {
  if(!input||input.actorId!==actorId||!input.question||!input.questionCode)return null;
  const path=taxonomy.paths.find(p=>p.id===input.pathId);
  const subject=taxonomy.subjects.find(s=>s.id===input.subjectId&&s.pathId===path?.id);
  const main=taxonomy.skills.find(s=>s.id===input.mainId&&s.subjectId===subject?.id&&s.kind==='main');
  const children=taxonomy.skills.filter(s=>s.parentSkillId===main?.id&&s.subjectId===subject?.id&&s.kind==='sub');
  const sub=children.find(s=>s.id===input.subId);
  const q=input.question;
  if(!path||!subject||!main||(children.length>0&&!sub)||(!children.length&&input.subId)||
     typeof q.text!=='string'||!Array.isArray(q.options)||q.options.length<2||q.options.length>12||q.options.some(o=>typeof o!=='string'))return null;
  const difficulty=String(q.difficulty||'').trim().toLowerCase();
  const correct=Number.isInteger(q.correctAnswer)&&q.correctAnswer>=0&&q.correctAnswer<q.options.length&&Boolean(q.options[q.correctAnswer]?.trim())?q.correctAnswer:-1;
  return {...createEmptyQuestionState(),...resolveQuestionPresentationDefaults(subject,path),numericStyle:'context',
    questionCode:input.questionCode,pathId:path.id,subjectId:subject.id,mainSkillId:main.id,subSkillId:sub?.id||'',
    text:q.text,options:[...q.options],optionAssetIds:q.options.map(()=>''),optionLabels:q.options.map(()=>''),correctOptionIndex:correct,
    explanation:typeof q.explanation==='string'?q.explanation:'',difficulty:difficulty==='easy'||difficulty==='سهل'?'easy':difficulty==='hard'||difficulty==='صعب'?'hard':'medium',
    examType:'practice',source:'ai-quiz-gen',generatedProvenance:{provider:String(input.provider||'ai'),model:String(input.model||''),skills:Array.isArray(q.skills)?q.skills.filter(s=>typeof s==='string'):[]},
  };
}
