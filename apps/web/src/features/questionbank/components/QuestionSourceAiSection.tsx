import type { Dispatch, SetStateAction } from 'react';
import type { QuestionCreateState } from '../questionCreate';

type Props = { create: QuestionCreateState; setCreate: Dispatch<SetStateAction<QuestionCreateState>> };

export function QuestionSourceAiSection({ create, setCreate }: Props) {
  return (
    <section id="qf-editor-source-ai" className="scroll-mt-24 space-y-3 rounded-xl border border-slate-200 bg-white p-3">
    <h3 className="text-sm font-black text-slate-900">المصدر والذكاء الاصطناعي</h3>
    <div className="grid gap-2 sm:grid-cols-2">
    <label className="text-xs font-bold text-slate-700">نوع الاختبار
    <input aria-label="نوع اختبار السؤال الجديد" value={create.examType} onChange={(e) => setCreate({ ...create, examType: e.target.value })} placeholder="مثال: قدرات، تحصيلي، مدرسي" className="mt-1 w-full rounded-xl border p-2 text-xs" />
    </label>
    <label className="text-xs font-bold text-slate-700">المصدر
    <input aria-label="مصدر السؤال الجديد" value={create.source} onChange={(e) => setCreate({ ...create, source: e.target.value })} placeholder="مثال: manual أو اسم الكتاب" className="mt-1 w-full rounded-xl border p-2 text-xs" />
    </label>
    </div>
    <details className="rounded-lg border border-slate-200 p-2">
    <summary className="cursor-pointer text-xs font-bold text-slate-800">سياق الذكاء الاصطناعي والشرح الصوتي (اختياري)</summary>
    <label className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-700">
    <input type="checkbox" checked={create.showAiContext} onChange={(e) => setCreate({ ...create, showAiContext: e.target.checked })} /> إظهار سياق الذكاء الاصطناعي
    </label>
    <label className="mt-2 block text-xs font-bold text-slate-700">النص المقروء للذكاء الاصطناعي
    <textarea aria-label="نص سؤال قابل للقراءة للذكاء الاصطناعي" value={create.aiReadableText} onChange={(e) => setCreate({ ...create, aiReadableText: e.target.value })} className="mt-1 min-h-12 w-full rounded-lg border p-2 text-xs" />
    </label>
    <label className="mt-2 block text-xs font-bold text-slate-700">وصف الرسم للذكاء الاصطناعي
    <textarea aria-label="وصف الرسم للذكاء الاصطناعي" value={create.aiVisualDescription} onChange={(e) => setCreate({ ...create, aiVisualDescription: e.target.value })} className="mt-1 min-h-12 w-full rounded-lg border p-2 text-xs" />
    </label>
    <label className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-700">
    <input type="checkbox" checked={create.showVoiceExplanation} onChange={(e) => setCreate({ ...create, showVoiceExplanation: e.target.checked })} /> إظهار الشرح الصوتي
    </label>
    <label className="mt-2 block text-xs font-bold text-slate-700">ملاحظات الشرح الصوتي
    <textarea aria-label="ملاحظات الشرح الصوتي" value={create.voiceNotes} onChange={(e) => setCreate({ ...create, voiceNotes: e.target.value })} className="mt-1 min-h-10 w-full rounded-lg border p-2 text-xs" />
    </label>
    </details>
    </section>
  );
}
