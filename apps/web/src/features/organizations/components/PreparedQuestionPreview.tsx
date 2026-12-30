import { Check, Eye, X } from 'lucide-react';
import { questionDifficultyLabel } from '../../../shared/questionDifficulty';
import { pathPresentation } from '../../../shared/questionPresentation';
import { QuestionDisplayContent } from '../../../shared/components/QuestionDisplayContent';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import { ChoiceArtwork } from '../../learning/components/ChoiceArtwork';
import type { QuestionPreview } from './usePreparedQuestions';

export function PreparedQuestionPreview({ preview, onClose }: { preview: QuestionPreview; onClose: () => void }) {
  const detail = preview.question;
  const staff = preview.kind === 'staff' ? preview.question : undefined;
  const published = preview.kind === 'published' ? preview.question : undefined;
  const version = staff?.version;
  const meta = version?.sourceMeta as { passage?: unknown } | null | undefined;
  const passage = staff ? (typeof meta?.passage === 'string' ? meta.passage : undefined) : published?.passage;
  const presentation = pathPresentation(detail.learnerPresentation, detail.pathCode);
  const image = version?.imageUrl || version?.imageAssetId || detail.imageUrl || detail.imageAssetId;
  const options = (detail.options ?? []).map(option => ({
    ...option, text: option.text || published?.embeddedOptionTexts?.[option.index] || '',
  }));
  const revision = staff?.currentVersion ?? published?.version;

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs" dir="rtl">
    <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-4" role="dialog" aria-label="معاينة السؤال">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700"><Eye size={18}/></span>
          <div>
            <h3 className="text-base font-black text-slate-900">معاينة السؤال</h3>
            <span className="text-[10px] text-slate-400 font-bold">المعرف: {detail.questionCode || detail.id} · الإصدار {revision}</span>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="إغلاق" className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><X size={18}/></button>
      </div>
      <QuestionDisplayContent
        question={{id:detail.id,version:revision,text:version?.text ?? detail.text ?? '',passage,options,
          pathCode:detail.pathCode,learnerPresentation:presentation,
          optionsEmbeddedInImage:version?.optionsEmbeddedInImage ?? detail.optionsEmbeddedInImage}}
        figure={image ? <QuestionAssetImage assetId={image} alt={version?.imageAlt || published?.imageAlt || 'صورة السؤال'} className="mx-auto max-h-[240px] max-w-full rounded-xl object-contain"/> : undefined}
        renderArtwork={(option,label)=><ChoiceArtwork asset={option.assetId} alt={`صورة الخيار ${label}`}/>}
        renderChoice={({index,label,labelsVisible,text,artwork,hasImages}) => {
          const isCorrect = staff?.version.correctOptionIndex === index;
          return <div data-correct-answer={isCorrect ? 'true' : undefined} className={`rounded-xl border p-2.5 text-xs font-bold ${hasImages ? 'choice-artwork-tile' : ''} ${isCorrect ? 'border-emerald-300 bg-emerald-50/70 text-emerald-800' : 'border-slate-200 bg-white text-slate-700'}`}>
            <div className="flex min-w-0 items-center gap-1.5">{labelsVisible ? <span>{label})</span> : null}{text}{isCorrect ? <Check size={14} className="text-emerald-600"/> : null}</div>
            {artwork}
          </div>;
        }}
      />
      {options.length === 0 ? <p className="text-xs font-bold text-slate-500">لا توجد خيارات نصية مرفقة لهذا السؤال.</p> : null}
      {version?.explanation ? <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3 text-xs font-bold text-indigo-900">الشرح: <QuestionRichContent value={version.explanation} presentation={presentation}/></div> : null}
      <div className="flex items-center justify-between pt-3 border-t border-slate-100">
        <div className="flex items-center gap-1.5">
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-black text-emerald-700 border border-emerald-100">معتمد ✓</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">{questionDifficultyLabel(version?.difficulty || detail.difficulty)}</span>
        </div>
        <button type="button" onClick={onClose} className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-black text-white hover:bg-slate-800">إغلاق المعاينة</button>
      </div>
    </div>
  </div>;
}
