import type { ReactNode } from 'react';
import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { QuestionDisplayContent,type DisplayChoice } from '../../../shared/components/QuestionDisplayContent';
import { QuestionAssetImage } from './QuestionAssetImage';
import { ChoiceArtwork } from './ChoiceArtwork';
import { checkpointMediaAssetId } from './checkpointAssets';

export type CheckpointDisplayQuestion = { id:string; text:string; options:string[]; imageAssetId?:string; imageUrl?:string; imageAlt?:string; passage?:string; optionsEmbeddedInImage?:boolean; optionAssetIds?:string[]; learnerPresentation?:LearnerQuestionPresentation; pathCode?:string };
export type CheckpointChoiceView = DisplayChoice;

export function CheckpointQuestionContent({question,onZoom,renderChoice}:{question:CheckpointDisplayQuestion;onZoom?:(url:string)=>void;renderChoice?:(choice:CheckpointChoiceView)=>ReactNode}){
  const asset=question.imageAssetId||checkpointMediaAssetId(question.imageUrl);
  const alt=question.imageAlt||'صورة السؤال';
  const figure=asset?<QuestionAssetImage assetId={asset} alt={alt} onZoom={onZoom}/>:question.imageUrl&&!question.imageUrl.trim().startsWith('/api/v1/media/assets/')?<img loading="lazy" decoding="async" src={question.imageUrl} alt={alt} className="mx-auto max-w-full object-contain"/>:null;
  return <QuestionDisplayContent question={{...question,options:question.options.map((text,index)=>({index,text,assetId:question.optionAssetIds?.[index]}))}} figure={figure} renderArtwork={(option,label)=><ChoiceArtwork asset={option.assetId} alt={`صورة الخيار ${label}`} onZoom={onZoom}/>} renderChoice={renderChoice} testId="checkpoint-question-content"/>;
}
