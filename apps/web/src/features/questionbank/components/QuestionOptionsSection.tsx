import type { ClipboardEvent, Dispatch, FocusEvent, SetStateAction } from 'react';
import type { QuestionCreateState } from '../questionCreate';

type TargetField = 'text' | 'passage' | 'explanation' | 'solvingStrategy' | `option-${number}`;
type RichFocus = (field: TargetField) => (event: FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type RichPaste = (field: TargetField) => (event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type CommonProps = { create: QuestionCreateState; setCreate: Dispatch<SetStateAction<QuestionCreateState>> };

type Props = CommonProps & { updateOption: (index: number, value: string) => void; registerFocus: RichFocus; handleRichPaste: RichPaste };

export function QuestionOptionsSection({ create, setCreate, updateOption, registerFocus, handleRichPaste }: Props) {
  return (
    <>
          <h3 id="qf-editor-options" className="mt-4 scroll-mt-24 text-sm font-black text-amber-900">الاختيارات والإجابة</h3>
          {create.type !== 'essay' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {create.options.map((v, i) => (
                <label key={i} className="text-xs font-bold">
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
                </label>
              ))}
            </div>
          ) : null}
    </>
  );
}
