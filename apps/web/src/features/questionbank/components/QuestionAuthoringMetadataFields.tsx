import { normalizeQuestionDifficulty } from '../questionLabels';
import type { FormulaControls } from '../hooks/useRichQuestionFields';
import type { QuestionFormulaField } from '../utils/questionFormulaComposer';
import type { ClipboardEvent, FocusEvent, Dispatch, SetStateAction } from 'react';
import type { QuestionCreateState } from '../questionCreate';

type Props = { create: QuestionCreateState; setCreate: Dispatch<SetStateAction<QuestionCreateState>> };

export function QuestionDifficultyField({ create, setCreate }: Props) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
    <label className="text-xs font-bold text-slate-700">مستوى الصعوبة
    <select aria-label="مستوى صعوبة السؤال الجديد" value={{easy:'Easy',medium:'Medium',hard:'Hard','':''}[normalizeQuestionDifficulty(create.difficulty)]} onChange={(e) => setCreate({ ...create, difficulty: e.target.value })} className="mt-1 w-full rounded-xl border bg-white p-2.5">
    {!normalizeQuestionDifficulty(create.difficulty) && <option value="">غير محدد</option>}
    <option value="Easy">سهل</option>
    <option value="Medium">متوسط</option>
    <option value="Hard">صعب</option>
    </select>
    </label>
    </div>
  );
}

export function QuestionHintField({ create, setCreate, formula, registerFocus, handleRichPaste }: Props & {formula:FormulaControls<QuestionFormulaField>;registerFocus:(field:QuestionFormulaField)=>(event:FocusEvent<HTMLTextAreaElement>)=>void;handleRichPaste:(field:QuestionFormulaField)=>(event:ClipboardEvent<HTMLTextAreaElement>)=>void}) {
  return (
    <label className="block text-xs font-bold text-slate-700">تلميح السؤال (اختياري)
    <textarea ref={formula.registerField('hint')} onFocus={registerFocus('hint')} onPaste={handleRichPaste('hint')} aria-label="تلميح السؤال الجديد" dir="auto" value={create.hint} onChange={(e) => setCreate({ ...create, hint: e.target.value })} placeholder="تلميح قصير يساعد الطالب دون كشف الإجابة..." className="mt-1 min-h-12 w-full rounded-xl border p-2.5" />
    </label>
  );
}
