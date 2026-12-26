import { useEffect, useState } from 'react';
import { apiFetch, csrfHeaders } from '../../../shared/api/http';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { useAuth } from '../../auth/state/AuthProvider';
import { QuestionCodeDisclosure } from './QuestionCodeDisclosure';

type ReviewStatus = 'new' | 'in_review' | 'resolved';
type Group = { questionId: string; questionCode: string; questionVersion: number; currentVersion: number; stem: string; noteCount: number; updatedAt: string; status: ReviewStatus; revision: number };
type Note = { id: string; note: string; assessmentTitle: string; updatedAt: string };
type Page<T> = { items: T[]; hasMore: boolean };
const base = '/api/v1/assessment-attempts/question-note-groups';
const labels: Record<ReviewStatus, string> = { new: 'جديد', in_review: 'قيد المراجعة', resolved: 'تمت المعالجة' };
const colors: Record<ReviewStatus, string> = { new: 'bg-amber-100 text-amber-900', in_review: 'bg-sky-100 text-sky-900', resolved: 'bg-emerald-100 text-emerald-900' };
const date = (value: string) => new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short', calendar: 'gregory' }).format(new Date(value));

function useNotesPage<T>(url: string | null, retry: number) {
  const [data, setData] = useState<Page<T> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!url) return;
    const abort = new AbortController();
    setData(null);
    setError(false);
    void apiFetch(url, { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('Could not load question notes');
      const value: Page<T> = await response.json();
      if (!abort.signal.aborted) setData(value);
    }).catch(() => { if (!abort.signal.aborted) setError(true); });
    return () => abort.abort();
  }, [url, retry]);
  return { data, error };
}

function Pagination({ page, hasMore, pending, onPage }: { page: number; hasMore: boolean; pending: boolean; onPage: (value: number) => void }) {
  return <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
    <button type="button" disabled={page === 1 || pending} onClick={() => onPage(page - 1)} className="min-h-10 rounded-lg border px-3 disabled:opacity-50">الصفحة السابقة</button>
    <span>صفحة {page}</span>
    <button type="button" disabled={!hasMore || pending} onClick={() => onPage(page + 1)} className="min-h-10 rounded-lg border px-3 disabled:opacity-50">الصفحة التالية</button>
  </div>;
}

function GroupCard({ group, onOpenQuestion, onChanged }: { group: Group; onOpenQuestion: (id: string) => void; onChanged: () => void }) {
  const { getCsrfToken } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const path = `${base}/${encodeURIComponent(group.questionId)}/${group.questionVersion}`;
  const details = useNotesPage<Note>(expanded ? `${path}?page=${page}` : null, retry);

  async function changeStatus(status: ReviewStatus) {
    if (pending || status === group.status) return;
    setPending(true); setError('');
    try {
      const csrf = await getCsrfToken();
      const response = await apiFetch(path, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...csrfHeaders(csrf) },
        body: JSON.stringify({ status, expectedRevision: group.revision }),
      });
      if (response.status === 409) {
        setError('وصل تحديث أحدث. حدّث الملاحظات قبل تغيير الحالة.');
        return;
      }
      if (response.status !== 204) throw new Error('Could not change status');
      onChanged();
    } catch {
      setError('تعذّر تغيير حالة المراجعة. حدّث الملاحظات ثم أعد المحاولة.');
    } finally {
      setPending(false);
    }
  }

  return <li className="space-y-3 rounded-xl border border-slate-200 p-3">
    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600">
      <span className={`rounded-full px-2.5 py-1 ${colors[group.status]}`}>{labels[group.status]}</span>
      <span className="rounded-full bg-slate-100 px-2.5 py-1">{group.noteCount} ملاحظة</span>
      <span>النسخة المبلّغ عنها: {group.questionVersion}</span>
      <QuestionCodeDisclosure code={group.questionCode} />
      <time dateTime={group.updatedAt}>آخر بلاغ: {date(group.updatedAt)}</time>
    </div>
    {group.currentVersion !== group.questionVersion && <p className="rounded-lg bg-amber-50 p-2 text-xs font-bold text-amber-900">تنبيه: البلاغات تخص نسخة سابقة. النسخة الحالية في البنك: {group.currentVersion}.</p>}
    <QuestionRichContent as="p" className="text-sm font-bold text-slate-900" value={group.stem || 'سؤال مصوّر'} />
    <div className="flex flex-wrap gap-2">
      <button className="min-h-10 rounded-lg border border-violet-200 px-3 text-xs font-black text-violet-800" type="button" onClick={() => onOpenQuestion(group.questionId)}>فتح السؤال في البنك</button>
      <button type="button" aria-expanded={expanded} onClick={() => { setExpanded(!expanded); setPage(1); setRetry(n=>n+1); }} className="min-h-10 rounded-lg border px-3 text-xs font-bold">{expanded ? 'إخفاء البلاغات' : 'عرض البلاغات'}</button>
    </div>
    {expanded && <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
      {details.error ? <p role="alert" className="text-sm">تعذّر تحميل البلاغات. <button type="button" className="font-bold underline" onClick={() => setRetry(n=>n+1)}>إعادة المحاولة</button></p>
      : !details.data ? <p role="status" className="text-sm">جاري تحميل البلاغات...</p>
      : details.data.items.length === 0 ? <p className="text-sm">لا توجد بلاغات في هذه الصفحة.</p>
      : <ul className="space-y-2">{details.data.items.map(item => <li key={item.id} className="rounded-lg bg-white p-3 text-sm">
        <div className="flex flex-wrap gap-2 text-xs font-bold text-slate-600"><span>الاختبار: {item.assessmentTitle}</span><time dateTime={item.updatedAt}>{date(item.updatedAt)}</time></div>
        <p className="mt-2 whitespace-pre-wrap break-words text-slate-800" dir="auto">{item.note}</p>
      </li>)}</ul>}
      <Pagination page={page} hasMore={Boolean(details.data?.hasMore)} pending={!details.data} onPage={setPage} />
      <div className="flex flex-wrap gap-2 items-center text-xs">
        <span className="font-bold">حالة المراجعة:</span>
        {(Object.keys(labels) as ReviewStatus[]).map(status => <button key={status} type="button" disabled={pending || group.status === status} onClick={() => void changeStatus(status)} className="min-h-10 rounded-lg border bg-white px-3 font-bold disabled:opacity-50">{labels[status]}</button>)}
      </div>
      {error && <p role="alert" className="text-rose-700 text-xs font-bold">{error}</p>}
    </div>}
  </li>;
}

export function StudentQuestionNotesPanel({ onOpenQuestion }: { onOpenQuestion: (id: string) => void }) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const { data, error } = useNotesPage<Group>(`${base}?page=${page}`, retry);
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby="student-question-notes">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="student-question-notes" className="font-black text-slate-900">ملاحظات الطلاب على الأسئلة</h2>
      <button type="button" className="min-h-10 rounded-lg border px-3 text-xs font-bold" onClick={() => setRetry(n=>n+1)}>تحديث الملاحظات</button>
    </div>
    <p className="text-xs text-slate-600">تُجمع البلاغات حسب السؤال والنسخة، ولا تغيّر المراجعة درجات الاختبارات السابقة.</p>
    {error ? <p role="alert">تعذّر تحميل الملاحظات. اضغط تحديث الملاحظات للمحاولة مرة أخرى.</p>
      : !data ? <p role="status">جاري تحميل الملاحظات...</p>
      : data.items.length === 0 ? <p className="text-sm text-slate-600">لا توجد ملاحظات في هذه الصفحة.</p>
      : <ul className="space-y-3">{data.items.map(group => <GroupCard key={`${group.questionId}:${group.questionVersion}`} group={group} onOpenQuestion={onOpenQuestion} onChanged={() => setRetry(n=>n+1)} />)}</ul>}
    <Pagination page={page} hasMore={Boolean(data?.hasMore)} pending={!data} onPage={setPage} />
  </section>;
}
