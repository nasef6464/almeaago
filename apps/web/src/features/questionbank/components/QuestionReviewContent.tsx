import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { QuestionStemLayout } from '../../../shared/components/QuestionStemLayout';
import { AutomaticChoiceGrid } from '../../../shared/components/AutomaticChoiceGrid';
import { optionLabel, pathPresentation, showOptionLabels, showOptionText, stripDuplicateOptionLabel } from '../../../shared/questionPresentation';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import { ChoiceArtwork } from '../../learning/components/ChoiceArtwork';
import { resolveQuestionPreviewMedia } from '../utils/questionMedia';
import type { QuestionSummary } from '../api/questionbank-client';

export function QuestionReviewContent({row, pathDescriptor, onZoom}: {row: Pick<QuestionSummary,'id'|'questionCode'|'currentVersion'|'text'|'imageUrl'|'imageAssetId'|'optionsEmbeddedInImage'|'learnerPresentation'|'options'|'type'>; pathDescriptor: string; onZoom: (url: string) => void}) {
  const presentation = pathPresentation(row.learnerPresentation, pathDescriptor);
  const embedded = !!row.optionsEmbeddedInImage;
  const media = resolveQuestionPreviewMedia(row.text || '',row.imageUrl,row.imageAssetId);
  const hasStemFigure = Boolean(media.resolvedImage || row.imageAssetId);
  const options = row.options || [];
  const hasChoiceImages = !embedded && options.some(o=>Boolean(o.assetId));
  return (
      <div className="min-w-0 learner-question-preview" data-learner-figure-fit={hasChoiceImages || undefined}>
        <QuestionStemLayout text={!embedded && (media.displayText || !hasStemFigure) ? (
          <QuestionRichContent as="div" className="min-w-0 text-base font-bold leading-relaxed" value={media.displayText || 'سؤال بصري / صورة'} presentation={presentation} />
        ) : null} figure={hasStemFigure ? (
          media.resolvedImage ? <button type="button" className="block w-full cursor-zoom-in" title="اضغط لتكبير صورة السؤال" aria-label={`تكبير صورة السؤال ${row.questionCode}`} onClick={()=>onZoom(media.resolvedImage || "")}>
            <img loading="lazy" decoding="async" src={media.resolvedImage} alt={row.questionCode} className="mx-auto block max-w-full object-contain" />
          </button> : <QuestionAssetImage assetId={row.imageAssetId || ''} alt={row.questionCode} onZoom={url=>onZoom(url)}/>
        ) : null}/>
        {options.length > 0 && <AutomaticChoiceGrid stemText={!embedded ? media.displayText : null} presentation={presentation} className="mt-4 gap-2" count={options.length} hasImages={hasChoiceImages} separatesStemArtwork={hasStemFigure&&hasChoiceImages} changeKey={JSON.stringify([row.id,row.currentVersion,options])}>
          {options.map(opt=>{
            const label = optionLabel(opt.index,presentation);
            const visible = stripDuplicateOptionLabel(opt.text,label,Boolean(opt.assetId),showOptionLabels(presentation,embedded));
            return <div key={opt.index} className={`min-w-0 rounded-xl border border-gray-200 bg-slate-50 p-2 font-bold text-slate-800 ${hasChoiceImages?'choice-artwork-tile':''}`}>
              <div className="min-w-0">
                {showOptionLabels(presentation,embedded)&&<span className="me-2 inline-block min-w-7 rounded-lg bg-white p-1 text-center">{label}</span>}
                {!embedded&&showOptionText(presentation,false)&&visible&&<QuestionRichContent className="choice-fit-text" value={visible} presentation={presentation}/>}
              </div>
              {hasChoiceImages&&<ChoiceArtwork asset={opt.assetId} alt={`صورة الخيار ${label}`} onZoom={url=>onZoom(url)}/>}
            </div>;
          })}
        </AutomaticChoiceGrid>}
        {row.options === undefined && !embedded && row.type!=='essay' && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs font-bold text-amber-900">خيارات السؤال غير متاحة في العرض الحالي؛ افتح التفاصيل إذا كانت لديك صلاحية المراجعة.</p>}
      </div>
  );
}
