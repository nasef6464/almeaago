import type { ClipboardEvent, Dispatch, FocusEvent, SetStateAction } from 'react';
import type { NumericStyle } from '../../../shared/questionPresentation';
import type { QuestionCreateState } from '../questionCreate';

type TargetField = 'text' | 'passage' | 'explanation' | 'solvingStrategy' | `option-${number}`;
type RichFocus = (field: TargetField) => (event: FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type RichPaste = (field: TargetField) => (event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type CommonProps = { create: QuestionCreateState; setCreate: Dispatch<SetStateAction<QuestionCreateState>> };

export function QuestionDisplaySettingsSection({ create, setCreate }: CommonProps) {
  return (
    <>
          <h3 id="qf-editor-display" className="mt-4 scroll-mt-24 text-sm font-black text-indigo-900">إعدادات العرض</h3>
          <fieldset className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
            <legend className="px-1 text-xs font-black text-indigo-900">طريقة عرض السؤال والخيارات</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">
                رقم السؤال (اختياري)
                <input
                  aria-label="رقم السؤال الاختياري"
                  maxLength={50}
                  value={create.questionNumber}
                  onChange={(e) => setCreate({ ...create, questionNumber: e.target.value })}
                  placeholder="اتركه فارغاً لاستخدام ترقيم الاختبار"
                  className="mt-1 w-full rounded-xl border bg-white p-2"
                />
              </label>
              <label className="text-xs font-bold text-slate-700">
                حروف الاختيارات الافتراضية
                <select
                  aria-label="حروف الاختيارات الافتراضية"
                  value={create.optionLabelStyle}
                  onChange={(e) =>
                    setCreate({ ...create, optionLabelStyle: e.target.value as 'arabic' | 'latin' })
                  }
                  className="mt-1 w-full rounded-xl border bg-white p-2"
                >
                  <option value="arabic">أ، ب، ج، د</option>
                  <option value="latin">A, B, C, D</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700">اتجاه الرياضيات<select aria-label="اتجاه الرياضيات الافتراضي" value={create.mathDirection ?? 'ltr'} onChange={(e) => setCreate({ ...create, mathDirection: e.target.value as 'ltr' | 'rtl' })} className="mt-1 w-full rounded-xl border bg-white p-2"><option value="ltr">LTR — KaTeX</option><option value="rtl">RTL — arabicRtlMath</option></select></label>
              <label className="text-xs font-bold text-slate-700">شكل الأرقام<select aria-label="شكل الأرقام" value={create.numericStyle ?? 'context'} onChange={e=>setCreate({...create,numericStyle:e.target.value as NumericStyle})} className="mt-1 w-full rounded-xl border bg-white p-2"><option value="context">حسب السياق (عربي / إنجليزي)</option><option value="arabic-indic">١٢٣ — هندية</option><option value="western">123 — عربية غربية</option><option value="preserve">كما كُتبت</option></select></label>
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-700">
              <label>
                <input
                  type="checkbox"
                  aria-label="إظهار رقم السؤال"
                  checked={create.showQuestionNumber}
                  onChange={(e) => setCreate({ ...create, showQuestionNumber: e.target.checked })}
                />{' '}
                إظهار رقم السؤال
              </label>
              <label>
                <input
                  type="checkbox"
                  aria-label="إظهار رموز الاختيارات"
                  checked={create.showOptionLabels}
                  onChange={(e) => setCreate({ ...create, showOptionLabels: e.target.checked })}
                />{' '}
                إظهار رموز الاختيارات
              </label>
              <label>
                <input
                  type="checkbox"
                  aria-label="إظهار نص الاختيارات"
                  checked={create.showOptionText}
                  onChange={(e) => setCreate({ ...create, showOptionText: e.target.checked })}
                />{' '}
                إظهار نص الاختيارات
              </label>
            </div>
          </fieldset>
    </>
  );
}
