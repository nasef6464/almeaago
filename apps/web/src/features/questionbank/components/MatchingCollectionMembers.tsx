import { useEffect, useRef, useState } from 'react';
import { questionBankClient, type QuestionCollection, type QuestionFilters } from '../api/questionbank-client';

type Preview = { matched: number; limit: number; token?: string };
const button = 'rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50';

export function MatchingCollectionMembers({ filters, banks, getCsrf, onStart, onApplied }: {
  filters: QuestionFilters;
  banks: QuestionCollection[];
  getCsrf: () => Promise<string>;
  onStart: () => void;
  onApplied: (changed: number) => void;
}) {
  const [bank, setBank] = useState('');
  const [operation, setOperation] = useState<'add' | 'remove'>('add');
  const [preview, setPreview] = useState<Preview>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const current = banks.find(b => b.id === bank);

  function clearPreview() {
    setPreview(undefined);
    setMessage('');
  }

  async function run(confirm: boolean) {
    if (request.current || !current || (confirm && !preview?.token)) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage('');
    onStart();
    try {
      const commit = confirm && preview?.token ? { token: preview.token, csrf: await getCsrf() } : undefined;
      if (controller.signal.aborted) return;
      const result = await questionBankClient.matchingCollectionMembers(bank, filters, operation, commit, controller.signal);
      if (controller.signal.aborted) return;
      if (confirm) {
        setPreview(undefined);
        onApplied(result.changed);
      } else {
        setPreview(result);
      }
    } catch {
      if (!controller.signal.aborted) {
        setPreview(undefined);
        setMessage(confirm ? 'تعذر تأكيد التنفيذ. راجع حالة البنك وأعد المعاينة قبل المحاولة مرة أخرى.' : 'تعذرت معاينة نتائج الفلتر.');
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <section aria-label="إدارة كل نتائج فلتر الأسئلة" className="space-y-2 rounded-xl border bg-white p-3">
    <h3 className="text-sm font-bold">تعديل كل نتائج الفلتر</h3>
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs font-bold">البنك المستهدف لكل النتائج
        <select className="ms-2 rounded-lg border p-2" disabled={busy} value={current?.id ?? ''}
          onChange={e => { setBank(e.target.value); clearPreview(); }}>
          <option value="">اختر بنكًا</option>
          {banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <label className="text-xs font-bold">إجراء كل النتائج
        <select className="ms-2 rounded-lg border p-2" disabled={busy} value={operation}
          onChange={e => { setOperation(e.target.value === 'remove' ? 'remove' : 'add'); clearPreview(); }}>
          <option value="add">إضافة للبنك</option>
          <option value="remove">استبعاد من البنك</option>
        </select>
      </label>
      <button type="button" className={button} disabled={busy || !current} onClick={() => void run(false)}>عاين كل نتائج الفلتر</button>
    </div>
    {current && preview && <div className="space-y-2 rounded-lg bg-slate-50 p-2 text-sm">
      {preview.matched > preview.limit
        ? <p>الفلتر يطابق أكثر من {preview.limit} سؤالًا. ضيّق الفلتر قبل التنفيذ.</p>
        : <p>عدد الأسئلة المطابقة: {preview.matched}.</p>}
      {preview.token && <>
        <p>{operation === 'add' ? 'إضافة هذه الأسئلة إلى' : 'استبعاد هذه الأسئلة من'} «{current.name}». لن تُحذف الأسئلة من المنصة.</p>
        <button type="button" className={button} disabled={busy} onClick={() => void run(true)}>أكّد تعديل كل النتائج</button>
      </>}
    </div>}
    <p role="status" className="text-xs">{message}</p>
  </section>;
}
