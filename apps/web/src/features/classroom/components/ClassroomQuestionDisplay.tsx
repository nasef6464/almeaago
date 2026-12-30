import type { ComponentProps } from 'react';
import { QuestionDisplayContent } from '../../../shared/components/QuestionDisplayContent';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import { ChoiceArtwork } from '../../learning/components/ChoiceArtwork';
import type { ClassroomLiveQuestion } from '../api/classroom-types';

type Props=Pick<ComponentProps<typeof QuestionDisplayContent>,'renderChoice'|'stemClassName'|'gridClassName'|'choiceTextClassName'|'className'> & {question:ClassroomLiveQuestion;onZoom?:(url:string)=>void};

export function ClassroomQuestionDisplay({question:q,onZoom,...props}:Props){
  return <QuestionDisplayContent {...props} independentEmbeddedContent question={{id:q.questionId,version:q.questionVersion,text:q.text||(!q.imageAssetId?'سؤال بصري':''),passage:q.passage,pathCode:q.pathCode,learnerPresentation:q.learnerPresentation,optionsEmbeddedInImage:q.optionsEmbeddedInImage,options:q.options}} figure={q.imageAssetId?<QuestionAssetImage assetId={q.imageAssetId} alt={q.imageAlt||'صورة السؤال'} onZoom={onZoom}/>:null} renderArtwork={(o,label)=><ChoiceArtwork asset={o.assetId} alt={`صورة الخيار ${label}`} onZoom={onZoom}/>}/>;
}
