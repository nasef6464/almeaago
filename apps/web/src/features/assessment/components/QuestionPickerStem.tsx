import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { pathPresentation, type LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { resolveQuestionPreviewMedia } from '../../questionbank/utils/questionMedia';

interface PickerStemRow {
  questionCode: string;
  text: string;
  imageUrl?: string;
  imageAlt?: string;
  imageAssetId?: string;
  optionsEmbeddedInImage?: boolean;
  learnerPresentation?: LearnerQuestionPresentation | null;
}

/** A bounded stem-only summary, not a full question or answer-key preview.
 * The caller supplies its already-authorized list row; never resolve an
 * asset ID or fetch detail for each row. Legacy direct-school lists may
 * lack presentation or embedded flags, so retain their text when uncertain.
 */
export function QuestionPickerStem({ row, pathDescriptor, onZoom }: {
  row: PickerStemRow;
  pathDescriptor: string;
  onZoom?: (url: string) => void;
}) {
  const { displayText, resolvedImage } = resolveQuestionPreviewMedia(row.text, row.imageUrl, row.imageAssetId);
  const presentation = pathPresentation(row.learnerPresentation, pathDescriptor);
  const embedded = Boolean(resolvedImage && row.optionsEmbeddedInImage);
  const artwork = resolvedImage ? <img loading="lazy" decoding="async" src={resolvedImage}
    alt={row.imageAlt || `صورة ${row.questionCode}`} className="mx-auto block max-h-44 max-w-full rounded-lg object-contain" /> : null;
  return <span className="mt-1.5 block min-w-0 space-y-2">
    {!embedded && displayText ? <QuestionRichContent className="block break-words text-sm leading-relaxed text-slate-700" value={displayText} presentation={presentation} /> : null}
    {artwork && (onZoom ? <button type="button" aria-label={`تكبير صورة السؤال ${row.questionCode}`}
      className="block w-full cursor-zoom-in rounded-lg border border-slate-200 bg-slate-50 p-1"
      onClick={() => onZoom(resolvedImage)}>{artwork}</button> : artwork)}
    {!displayText && !artwork ? <span className="block text-xs text-slate-500">معاينة نص السؤال أو صورته غير متاحة في القائمة.</span> : null}
  </span>;
}
