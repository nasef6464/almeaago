import { useEffect, useState } from 'react';
import { apiFetch } from '../../../shared/api/http';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { QuestionCodeDisclosure } from './QuestionCodeDisclosure';

type Note = { id: string; questionId: string; questionCode: string; questionVersion: number; stem: string; note: string; updatedAt: string };
type NotesPage = { items: Note[]; hasMore: boolean };

export function StudentQuestionNotesPanel({ onOpenQuestion }: { onOpenQuestion: (id: string) => void }) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<NotesPage | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    setData(null);
    setError(false);
    void apiFetch(`/api/v1/assessment-attempts/question-notes?page=${page}`, { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load question notes');
        const currentPage: NotesPage = await response.json();
        if (!abort.signal.aborted) setData(currentPage);
      })
      .catch(() => { if (!abort.signal.aborted) setError(true); });
    return () => abort.abort();
  }, [page, retry]);

  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby="student-question-notes">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="student-question-notes" className="font-black text-slate-900">ملاحظات الطلاب على الأسئلة</h2>
      <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-bold" onClick={() => setRetry((value) => value + 1)}>تحديث الملاحظات</button>
    </div>
    {error ? <p role="alert">تعذّر تحميل الملاحظات. اضغط تحديث الملاحظات للمحاولة مرة أخرى.</p>
      : !data ? <p role="status">جاري تحميل الملاحظات...</p>
      : data.items.length === 0 ? <p className="text-sm text-slate-600">لا توجد ملاحظات في هذه الصفحة.</p>
      : <ul className="space-y-2">{data.items.map((item) => <li key={item.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600">
          <span>النسخة المبلّغ عنها: {item.questionVersion}</span>
          <QuestionCodeDisclosure code={item.questionCode} />
          <time dateTime={item.updatedAt}>{new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', calendar: 'gregory' }).format(new Date(item.updatedAt))}</time>
        </div>
        <QuestionRichContent as="p" className="text-sm font-bold text-slate-900" value={item.stem || 'سؤال مصوّر'} />
        <p className="whitespace-pre-wrap break-words rounded-lg bg-amber-50 px-3 py-2 text-sm text-slate-800" dir="auto">{item.note}</p>
        <button className="rounded-lg border border-violet-200 px-3 py-2 text-xs font-black text-violet-800" type="button" onClick={() => onOpenQuestion(item.questionId)}>فتح السؤال في البنك</button>
      </li>)}</ul>}
    <div className="flex flex-wrap gap-2 text-xs font-bold">
      <button type="button" disabled={page === 1 || !data} onClick={() => { setData(null); setPage(page - 1); }} className="rounded-lg border px-3 py-2 disabled:opacity-50">الصفحة السابقة</button>
      <button type="button" disabled={!data?.hasMore} onClick={() => { setData(null); setPage(page + 1); }} className="rounded-lg border px-3 py-2 disabled:opacity-50">الصفحة التالية</button>
    </div>
  </section>;
}
