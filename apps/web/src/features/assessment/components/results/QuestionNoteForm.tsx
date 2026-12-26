import { MessageSquarePlus } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { apiFetch, csrfHeaders } from '../../../../shared/api/http';
import { useAuth } from '../../../auth/state/AuthProvider';

type Props = { attemptId: string; questionId: string };

export function QuestionNoteForm({ attemptId, questionId }: Props) {
  const { getCsrfToken } = useAuth();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [loadState, setLoadState] = useState<'initial' | 'loading' | 'ready' | 'failed'>('initial');
  const [error, setError] = useState('');
  const path = `/api/v1/assessment-attempts/${encodeURIComponent(attemptId)}/questions/${encodeURIComponent(questionId)}/note`;
  const trimmed = note.trim();
  const inBounds = trimmed.length > 0 && Array.from(trimmed).length <= 500;

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  async function loadNote() {
    setLoadState('loading');
    try {
      const response = await apiFetch(path);
      if (!response.ok) throw new Error('Could not read question note');
      const previous: { note: string | null } = await response.json();
      setNote(previous.note || '');
      setSent(Boolean(previous.note));
      setLoadState('ready');
    } catch {
      setLoadState('failed');
    }
  }

  function toggle() {
    if (open) { close(); return; }
    setOpen(true);
    if (loadState === 'initial') void loadNote();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !inBounds || loadState !== 'ready') return;
    setPending(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const response = await apiFetch(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...csrfHeaders(csrf) },
        body: JSON.stringify({ note: trimmed }),
      });
      if (response.status !== 204) throw new Error('Question note was not saved');
      setSent(true);
      close();
    } catch {
      setError('تعذّر إرسال الملحوظة. يمكنك المحاولة مرة أخرى.');
    } finally {
      setPending(false);
    }
  }

  return <>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={id}
      onClick={toggle}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600">
      <MessageSquarePlus size={15} aria-hidden="true" />
      {sent ? 'تعديل الملحوظة' : 'إرسال ملحوظة'}
    </button>
    <span role="status" className="text-xs font-bold text-emerald-700">{sent ? 'وصلت ملحوظتك إلى بنك الأسئلة.' : ''}</span>
    <form hidden={!open} id={id} onSubmit={(event) => void submit(event)}
      onKeyDown={(event) => { if (event.key === 'Escape' && !pending) { event.stopPropagation(); close(); } }}
      className="w-full space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
      {loadState === 'loading' && <p role="status">جاري تحميل الملحوظة...</p>}
      {loadState === 'failed' && <p role="alert">تعذّر تحميل الملحوظة. <button type="button" onClick={() => void loadNote()} className="font-bold underline">إعادة المحاولة</button></p>}
      <label htmlFor={`${id}-note`} className="block font-bold">إيه المشكلة في السؤال؟</label>
      <textarea id={`${id}-note`} dir="auto" rows={3} value={note} maxLength={1000} aria-describedby={`${id}-help`}
        disabled={pending || loadState !== 'ready'} onChange={(event) => setNote(event.target.value)}
        className="w-full resize-y rounded-lg border border-slate-300 bg-white p-2 focus-visible:outline-2 focus-visible:outline-indigo-600" />
      <p id={`${id}-help`} className="text-xs text-slate-600">اذكر المشكلة باختصار، من غير أي بيانات شخصية. الحد الأقصى 500 حرف.</p>
      {error && <p role="alert" className="text-xs font-bold text-rose-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending || !inBounds || loadState !== 'ready'} className="min-h-10 rounded-lg bg-indigo-700 px-4 text-xs font-black text-white disabled:opacity-50">
          {pending ? 'جاري الإرسال...' : 'إرسال إلى بنك الأسئلة'}
        </button>
        <button type="button" onClick={close} disabled={pending} className="min-h-10 rounded-lg px-3 text-xs font-bold text-slate-700">إلغاء</button>
      </div>
    </form>
  </>;
}
