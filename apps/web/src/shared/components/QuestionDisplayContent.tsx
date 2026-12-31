import type { ReactNode } from 'react';
import { assessmentOptionLabel,pathPresentation,showOptionLabels,showOptionText,stripDuplicateOptionLabel,type LearnerQuestionPresentation } from '../questionPresentation';
import { resolveEffectiveEmbeddedOptions } from '../questionModel';
import { AutomaticChoiceGrid } from './AutomaticChoiceGrid';
import { QuestionRichContent } from './QuestionRichContent';
import { QuestionStemLayout } from './QuestionStemLayout';

export type DisplayOption = { index:number; text:string; assetId?:string };
export type DisplayQuestion = {
  id:string; version?:number; text:string; passage?:string; options:DisplayOption[];
  optionsEmbeddedInImage?:boolean; pathCode?:string; learnerPresentation?:LearnerQuestionPresentation|null;
};
export type DisplayChoice = { index:number; displayIndex:number; label:string; labelsVisible:boolean; text:ReactNode; artwork:ReactNode; hasImages:boolean; hasArtwork:boolean };
type Props = {
  question:DisplayQuestion; figure?:ReactNode; renderArtwork?:(option:DisplayOption,label:string)=>ReactNode;
  renderChoice?:(choice:DisplayChoice)=>ReactNode; className?:string; stemClassName?:string;
  gridClassName?:string; choiceTextClassName?:string; testId?:string; title?:string;
  // Legacy combined pictures can have genuinely independent prose/choices.
  // Explicit presentation rules still govern choices in this mode.
  independentEmbeddedContent?:boolean;
};

/** The shared content renderer never decides correctness, timing, grading
 * or permissions. Display order and persisted answer indices stay separate. */
export function QuestionDisplayContent({
  question,figure,renderArtwork,renderChoice,className='',stemClassName='text-base sm:text-lg font-bold leading-relaxed',
  gridClassName='gap-2.5',choiceTextClassName='',testId='question-display-content',title,independentEmbeddedContent=false,
}:Props) {
  const embedded=resolveEffectiveEmbeddedOptions(question.optionsEmbeddedInImage,Boolean(figure));
  const presentation=pathPresentation(question.learnerPresentation,question.pathCode);
  const options=question.options;
  const hasImages=!embedded&&options.some(o=>Boolean(o.assetId));
  const labelsVisible=showOptionLabels(presentation,embedded);
  const canShowStem=!embedded||independentEmbeddedContent;
  const textVisible=canShowStem&&showOptionText(presentation,embedded);
  return <div className={`min-w-0 space-y-3 ${className}`} data-testid={testId}>
    {canShowStem&&question.passage?<QuestionRichContent as="div" value={question.passage} presentation={presentation} className="rounded-xl border bg-slate-50 p-3 text-sm font-bold leading-7 dark:bg-slate-900"/>:null}
    <QuestionStemLayout text={canShowStem&&question.text?<QuestionRichContent as="div" value={question.text} presentation={presentation} className={stemClassName}/>:null} figure={figure}/>
    {options.length>0?<AutomaticChoiceGrid stemText={canShowStem?question.text:null} presentation={presentation} className={gridClassName} count={options.length} hasImages={hasImages} separatesStemArtwork={hasImages&&Boolean(figure)} changeKey={JSON.stringify([question.id,question.version,options,presentation])}>
      {options.map((option,displayIndex)=>{
        const {index}=option;
        const label=assessmentOptionLabel(title,{...question,learnerPresentation:presentation,optionsEmbeddedInImage:embedded},option,displayIndex);
        const hasArtwork=!embedded&&Boolean(option.assetId);
        const visible=stripDuplicateOptionLabel(option.text,label,hasArtwork,labelsVisible);
        const text=textVisible&&visible?<QuestionRichContent className={`choice-fit-text ${choiceTextClassName}`} value={visible} presentation={presentation}/>:null;
        const artwork=hasImages?renderArtwork?.(option,label):null;
        const choice={index,displayIndex,label,labelsVisible,text,artwork,hasImages,hasArtwork};
        return <div key={index} className="min-w-0 grid">{renderChoice?renderChoice(choice):<div className={`min-w-0 rounded-lg border px-2 py-2 text-sm font-bold ${hasImages?'choice-artwork-tile':''}`}><label className="flex min-w-0 items-center gap-2"><input type="radio" name={`preview-${question.id}`} aria-label={label} disabled/>{labelsVisible?<span className="shrink-0">{label}</span>:null}{text}</label>{artwork}</div>}</div>;
      })}
    </AutomaticChoiceGrid>:null}
  </div>;
}
