import type { ClipboardEvent, Dispatch, FocusEvent, SetStateAction } from 'react';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import type { QuestionCreateState } from '../questionCreate';

type TargetField = 'text' | 'passage' | 'explanation' | 'solvingStrategy' | `option-${number}`;
type RichFocus = (field: TargetField) => (event: FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type RichPaste = (field: TargetField) => (event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type CommonProps = { create: QuestionCreateState; setCreate: Dispatch<SetStateAction<QuestionCreateState>> };

type Props = CommonProps & { allowArtwork: boolean; pending: string; failedOptionUpload: number | null; cancelFailedOptionUpload: () => void; uploadOptionImage: (index: number, file: File) => Promise<void>; updateOption: (index: number, value: string) => void; registerFocus: RichFocus; handleRichPaste: RichPaste };

export function QuestionOptionsSection({ create, setCreate, updateOption, registerFocus, handleRichPaste, allowArtwork, pending, uploadOptionImage, failedOptionUpload, cancelFailedOptionUpload }: Props) {
  return (
    <>
          <h3 id="qf-editor-options" className="mt-4 scroll-mt-24 text-sm font-black text-amber-900">الاختيارات والإجابة</h3>
          {!allowArtwork ? <p className="text-xs text-slate-600">رفع صورة مستقلة لكل خيار متاح حاليًا لمدير المنصة فقط.</p> : null}
          {create.type !== 'essay' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {create.options.map((v, i) => (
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
                      aria-label={`نص الخيار ${i + 1}`}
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
                      onChange={() => setCreate({ ...create, correctOptionIndex: i })}
                      className="accent-emerald-600"
                    />
                  </div>
                  {allowArtwork && !create.optionsEmbeddedInImage ? (
                    <div className="mt-2 space-y-1">
                      {create.optionAssetIds[i] ? <QuestionAssetImage assetId={create.optionAssetIds[i]} alt={`صورة الخيار ${i + 1}`} className="max-h-24 max-w-full object-contain" /> : null}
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
              ))}
            </div>
          ) : null}
    </>
  );
}
