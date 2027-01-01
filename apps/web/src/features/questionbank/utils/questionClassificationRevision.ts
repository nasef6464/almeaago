import type {QuestionDetail,QuestionSkillLink,QuestionSummary,QuestionVersionWrite} from '../api/questionbank-client';
import {sameQuestionSkillLinks} from './questionSkillClassification.ts';
export const classificationNote='تعديل تصنيف المهارات فقط';
const record=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
/** A skill-only editor uses the same version contract, preserving every authored field. */
export function classificationRevision(question:QuestionDetail,skillLinks:QuestionSkillLink[]):QuestionVersionWrite|null {
  const v=question.version;
  // Legacy non-object metadata requires the existing explicit content review.
  if(!record(v.sourceMeta)||!record(v.aiContext)||!record(v.voiceExplanation)||question.options.some((option,index)=>option.index!==index))return null;
  return {pathId:question.pathId,subjectId:question.subjectId,type:v.type,text:v.text,imageAssetId:v.imageAssetId,imageAlt:v.imageAlt,
    optionsEmbeddedInImage:v.optionsEmbeddedInImage,correctOptionIndex:v.correctOptionIndex,explanation:v.explanation,hint:v.hint,
    solvingStrategy:v.solvingStrategy,videoUrl:v.videoUrl,sourceMeta:v.sourceMeta,aiContext:v.aiContext,voiceExplanation:v.voiceExplanation,
    difficulty:v.difficulty,examType:v.examType,source:v.source,year:v.year,revisionNote:classificationNote,
    options:question.options.map(option=>({text:option.text,assetId:option.assetId})),skillLinks};
}
export function isClassificationTarget(row:QuestionSummary):boolean{
  return row.ownerType==='platform'&&row.workflowStatus!=='archived'&&Boolean(row.pathId&&row.subjectId);
}
export function validClassificationSelection(rows:readonly QuestionSummary[]):boolean{
  const first=rows[0];
  return Boolean(first&&rows.length<=100&&new Set(rows.map(row=>row.id)).size===rows.length&&rows.every(row=>isClassificationTarget(row)&&row.pathId===first.pathId&&row.subjectId===first.subjectId));
}
export function sameClassificationHead(expected:QuestionSummary,current:QuestionDetail):boolean{
  return expected.id===current.id&&expected.currentVersion===current.currentVersion&&expected.workflowStatus===current.workflowStatus&&expected.pathId===current.pathId&&expected.subjectId===current.subjectId&&isClassificationTarget(current);
}
export function unchangedClassificationHead(expected:QuestionDetail,current:QuestionDetail):boolean{
  return sameClassificationHead(expected,current)&&sameQuestionSkillLinks(expected.skillLinks,current.skillLinks);
}
