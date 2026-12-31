import { QuestionFormulaButton } from './QuestionFormulaComposer';
import type { FormulaControls } from '../hooks/useRichQuestionFields';
import type { QuestionFormulaField } from '../utils/questionFormulaComposer';
import type { ClipboardEvent, Dispatch, FocusEvent, SetStateAction } from 'react';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import { OptionDrawing } from './LazyQuestionDrawingPad';
import type { QuestionCreateState } from '../questionCreate';
import { hasTrueFalseExtraOptions } from '../utils/questionCreateBuilder';

type TargetField = QuestionFormulaField;
type RichFocus = (field: TargetField) => (event: FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type RichPaste = (field: TargetField) => (event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type CommonProps = { create: QuestionCreateState; setCreate: Dispatch<SetStateAction<QuestionCreateState>> };

type Props = CommonProps & { formula: FormulaControls<TargetField>; allowArtwork: boolean; pending: string; failedOptionUpload: number | null; cancelFailedOptionUpload: () => void; uploadOptionImage: (index: number, file: File, remember?:(id:string,csrf?:string)=>Promise<void>) => Promise<boolean>; updateOption: (index: number, value: string) => void; registerFocus: RichFocus; handleRichPaste: RichPaste };

export function QuestionOptionsSection({ create, setCreate, formula, updateOption, registerFocus, handleRichPaste, allowArtwork, pending, uploadOptionImage, failedOptionUpload, cancelFailedOptionUpload }: Props) {
  return (
    <>
          <h3 id="qf-editor-options" className="mt-4 scroll-mt-24 text-sm font-black text-amber-900">الاختيارات والإجابة</h3>
          {!allowArtwork ? <p className="text-xs text-slate-600">رفع صورة مستقلة لكل خيار متاح حاليًا لمدير المنصة فقط.</p> : null}
          {create.type === 'true_false' && (
            <p className="mt-2 text-xs font-bold text-slate-700">الصح والخطأ: خياران فقط، وإجابة صحيحة واحدة.</p>
          )}
          {hasTrueFalseExtraOptions(create) && (
            <p role="alert" className="mt-2 text-xs font-bold text-rose-700">احذف نصوص وصور ورموز الخيارات الزائدة أو اختر نوع اختيار من متعدد. لن تُحذف البيانات تلقائيًا.</p>
          )}
          {create.type !== 'essay' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {create.options.map((v, i) => {
                // Keep authored extras visible for deliberate removal rather than
                // destroying them when switching from a multiple-choice item.
                if (create.type === 'true_false' && i >= 2 && !v.trim() &&
                    !create.optionAssetIds[i]?.trim() && !create.optionLabels[i]?.trim()) return null;
                return (
                <div key={i} className="text-xs font-bold">
                  الخيار {['أ', 'ب', 'ج', 'د'][i] || i + 1}
                  <div className="mt-1 flex gap-2">
                    <input
                      aria-label={`رمز الخيار ${i + 1}`}
                      maxLength={24}
                      value={create.optionLabels[i]}
                      onChange={(e) =>
                        setCreate((prev) => ({
                          ...prev,
                          optionLabels: prev.optionLabels.map((label, index) =>
                            index === i ? e.target.value : label
                          ),
                        }))
                      }
                      placeholder={
                        create.optionLabelStyle === 'latin'
                          ? ['A', 'B', 'C', 'D'][i]
                          : ['أ', 'ب', 'ج', 'د'][i]
                      }
                      className="w-16 rounded-xl border p-2 text-center text-xs"
                    />
                    <input
                      aria-label={`نص الخيار ${i + 1}`} ref={formula.registerField(`option-${i}`)}
                      dir="auto"
                      value={v}
                      onFocus={registerFocus(`option-${i}`)}
                      onPaste={handleRichPaste(`option-${i}`)}
                      onChange={(e) => updateOption(i, e.target.value)}
                      placeholder={
                        create.optionsEmbeddedInImage
                          ? `قيمة الخيار في الصورة (أو الرمز)`
                          : `محتوى الخيار ${i + 1}`
                      }
                      className="min-w-0 flex-1 rounded-xl border p-2 text-xs"
                    />
                    <input
                      aria-label={`الإجابة الصحيحة ${i + 1}`}
                      type="radio"
                      name="correct-option"
                      checked={create.correctOptionIndex === i}
                      disabled={create.type === 'true_false' && i >= 2}
                      onChange={() => setCreate({ ...create, correctOptionIndex: i })}
                      className="accent-emerald-600"
                    />
                  </div>
                  <QuestionFormulaButton field={`option-${i}`} formula={formula}/>
                  {allowArtwork && !create.optionsEmbeddedInImage ? (
                    <div className="mt-2 space-y-1">
                      {create.optionAssetIds[i] ? <QuestionAssetImage assetId={create.optionAssetIds[i]} alt={`صورة الخيار ${i + 1}`} className="max-h-24 max-w-full object-contain" /> : null}
                      <OptionDrawing index={i} assetId={create.optionAssetIds[i]} upload={uploadOptionImage} disabled={Boolean(pending)||(failedOptionUpload!==null&&failedOptionUpload!==i)}/>
                      <input type="file" aria-label={`ملف صورة الخيار ${i + 1}`} accept="image/jpeg,image/png,image/webp" disabled={Boolean(pending) || (failedOptionUpload !== null && failedOptionUpload !== i)} onChange={event => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = '';
                        if (file) void uploadOptionImage(i, file);
                      }} className="block max-w-full text-xs" />
                      {failedOptionUpload === i ? <button type="button" onClick={cancelFailedOptionUpload} className="text-indigo-700 underline">إلغاء محاولة رفع صورة الخيار {i + 1}</button> : null}
                      {create.optionAssetIds[i] ? <button type="button" disabled={Boolean(pending)} onClick={() => setCreate(prev => ({ ...prev, optionAssetIds: prev.optionAssetIds.map((id, index) => index === i ? '' : id) }))} className="text-rose-700 underline">إزالة صورة الخيار {i + 1}</button> : null}
                    </div>
                  ) : null}
                </div>
              ); })}
            </div>
          ) : null}
    </>
  );
}
