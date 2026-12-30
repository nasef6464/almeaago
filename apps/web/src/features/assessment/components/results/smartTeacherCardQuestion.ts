import type { ReviewQuestion } from '../../api/attempt-client';
import type { SmartTeacherCardQuestion } from '../../../ai/components/teaching/SmartTeacherQuestionCard';
import { resolveQuestionPreviewMedia } from '../../../questionbank/utils/questionMedia';

/** Project only the already-authorized review row. Display never changes
 * original indices, never requests extra data, and never supplies AI inputs. */
export function buildSmartTeacherCardQuestion(
  question: ReviewQuestion, title: string, showAnswers: boolean,
): SmartTeacherCardQuestion {
  const {displayText,resolvedImage}=resolveQuestionPreviewMedia(question.text,question.imageUrl,question.imageAssetId);
  return {
    id:question.questionId, version:question.questionVersion, title,
    text:displayText, passage:question.passage,
    imageUrl:resolvedImage, imageAssetId:question.imageAssetId, imageAlt:question.imageAlt,
    // Do not conceal the only surviving text when a legacy combined picture has no media.
    optionsEmbeddedInImage:question.optionsEmbeddedInImage && Boolean(resolvedImage || question.imageAssetId),
    options:question.options.map(option=>({index:option.index,text:option.text,assetId:option.imageUrl || option.assetId})),
    learnerPresentation:question.learnerPresentation, pathCode:question.pathCode,
    selectedOptionIndex:question.selectedOptionIndex,
    correctOptionIndex:showAnswers?question.correctOptionIndex:undefined,
  };
}
