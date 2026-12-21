import type { Dispatch, SetStateAction } from 'react';
import type { QuestionCreateState } from '../questionCreate';

type Props = { create: QuestionCreateState; setCreate: Dispatch<SetStateAction<QuestionCreateState>> };

export function QuestionDifficultyField({ create, setCreate }: Props) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
    <label className="text-xs font-bold text-slate-700">مستوى الصعوبة
    <select aria-label="مستوى صعوبة السؤال الجديد" value={create.difficulty} onChange={(e) => setCreate({ ...create, difficulty: e.target.value })} className="mt-1 w-full rounded-xl border bg-white p-2.5">
    <option value="Easy">سهل</option>
    <option value="Medium">متوسط</option>
    <option value="Hard">صعب</option>
    </select>
    </label>
    </div>
  );
}

export function QuestionHintField({ create, setCreate }: Props) {
  return (
    <label className="block text-xs font-bold text-slate-700">تلميح السؤال (اختياري)
    <textarea aria-label="تلميح السؤال الجديد" dir="auto" value={create.hint} onChange={(e) => setCreate({ ...create, hint: e.target.value })} placeholder="تلميح قصير يساعد الطالب دون كشف الإجابة..." className="mt-1 min-h-12 w-full rounded-xl border p-2.5" />
    </label>
  );
}
