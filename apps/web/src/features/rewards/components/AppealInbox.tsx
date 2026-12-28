import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { rewardsClient, type RewardAppeal, type RewardLedgerEntry } from '../api/rewards-client';

const button = 'rounded-xl bg-indigo-700 px-4 py-2 font-bold text-white disabled:opacity-60';
const link = 'py-2 font-bold text-indigo-700 hover:underline disabled:opacity-60';

function movement(amount: number, currency: string, at: string) {
  return `${amount} ${currency.toUpperCase()} · ${new Date(at).toLocaleString('ar-EG')}`;
}

interface Props {
  review?: boolean;
  entries?: RewardLedgerEntry[];
}

export function AppealInbox({ review = false, entries = [] }: Props) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user?.roles.includes(review ? 'admin' : 'student')) return null;
  const label = review ? 'الاعتراضات بانتظار الرد' : 'اعتراضاتي على الحركات';
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm" aria-label={label}>
    <button type="button" className={link} aria-expanded={open} onClick={() => setOpen(!open)}>
      {label} {open ? '−' : '+'}
    </button>
    {open && <InboxContents key={user.id} entries={entries} review={review} />}
  </section>;
}

function InboxContents({ review, entries }: Required<Props>) {
  const { getCsrfToken } = useAuth();
  const [items, setItems] = useState<RewardAppeal[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const current = useRef<AbortController | null>(null);

  const load = useCallback(async (before = '') => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setError('');
    try {
      const { appeals } = await rewardsClient.appeals(review, before, controller.signal);
      if (controller.signal.aborted) return;
      if (!Array.isArray(appeals)) throw new Error('Invalid appeals response');
      setItems(old => before ? [...old, ...appeals] : appeals);
      setMore(appeals.length === 30);
    } catch {
      if (!controller.signal.aborted) setError('تعذر تحميل الاعتراضات. أعد التحديث.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }, [review]);

  useEffect(() => {
    void load();
    return () => current.current?.abort();
  }, [load]);

  async function send() {
    if (busy || !message.trim() || !selected) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const token = await getCsrfToken();
      if (current.current?.signal.aborted) return;
      await rewardsClient.sendAppeal(selected, message.trim(), token, review);
      if (current.current?.signal.aborted) return;
      setMessage('');
      setSelected('');
      setNotice(review ? 'تم إرسال الرد دون تعديل الرصيد.' : 'تم إرسال الاعتراض للمراجعة.');
      await load();
    } catch (err) {
      const status = (err as { status?: number }).status;
      setError(status === 409 ? 'سبق تقديم اعتراض على هذه الحركة. حدّث القائمة.'
        : status === 404 ? 'لم يعد الطلب متاحًا. حدّث القائمة.' : 'تعذر تأكيد الإرسال. حدّث القائمة قبل المحاولة مجددًا.');
      setBusy(false);
    }
  }

  const options = entries.filter(entry => !items.some(item => item.entryId === entry.id));
  const editor = <div className="mt-3 space-y-2">
    <label className="block">{review ? 'الرد على الطالب' : 'سبب الاعتراض'}
      <textarea className="mt-1 block w-full rounded-lg border border-slate-300 p-2" maxLength={500}
        value={message} disabled={busy} onChange={event => setMessage(event.target.value)} />
    </label>
    <p className="text-xs text-slate-600">لا تكتب معلومات شخصية. المراجعة لا تغيّر النقاط أو الدرجات.</p>
    <button type="button" className={button} disabled={busy || !message.trim()} onClick={send}>
      {review ? 'إرسال الرد' : 'إرسال الاعتراض'}
    </button>
    <button type="button" className={link + ' mx-3'} disabled={busy} onClick={() => { setSelected(''); setMessage(''); }}>إلغاء</button>
  </div>;
  return <div className="space-y-3">
    <button type="button" className={link} disabled={busy} onClick={() => { setSelected(''); setMessage(''); setNotice(''); void load(); }}>تحديث الاعتراضات</button>
    {busy && <p role="status">جارٍ التحقق…</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {!review && options.length > 0 && <label className="block">اختيار حركة للاعتراض
      <select className="mt-1 w-full rounded-lg border p-2" value={selected} disabled={busy}
        onChange={event => { setSelected(event.target.value); setMessage(''); setNotice(''); }}>
        <option value="">اختر من آخر الحركات</option>
        {options.map(e => <option key={e.id} value={e.id}>{movement(e.signedDelta, e.currency, e.createdAt)} · {e.id.slice(-6)}</option>)}
      </select>
    </label>}
    {!review && selected && editor}
    {!items.length && !busy && !error && <p>{review ? 'لا توجد اعتراضات بانتظار الرد.' : 'لم تقدّم أي اعتراض بعد.'}</p>}
    {items.map(item => <article key={item.id} className="space-y-2 break-words border-t pt-3">
      <strong><bdi>{movement(item.signedDelta, item.currency, item.entryAt)}</bdi></strong>
      <p className="text-xs text-slate-600">الحركة <bdi className="break-all">{item.entryId}</bdi></p>
      <p>الاعتراض · {item.reason}</p>
      {review ? selected === item.id ? editor :
        <button type="button" className={link} disabled={busy || !!selected} onClick={() => { setSelected(item.id); setNotice(''); }}>كتابة رد</button>
        : <p>{item.reply ? 'رد الإدارة · ' + item.reply : 'بانتظار المراجعة'}</p>}
    </article>)}
    {more && <button type="button" className={link} disabled={busy} onClick={() => load(items[items.length - 1].id)}>اعتراضات أقدم</button>}
  </div>;
}
