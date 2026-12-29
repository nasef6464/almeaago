import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { rewardsClient, type ReviewBudget } from '../api/rewards-client';

const action = 'cursor-pointer rounded-xl bg-indigo-700 px-3 py-2 font-bold text-white disabled:opacity-60';

export function BudgetApproval() {
  const { getCsrfToken } = useAuth();
  const [budgets, setBudgets] = useState<ReviewBudget[]>();
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function load() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setSelected('');
    setNotice('');
    setError('');
    setBudgets(undefined);
    try {
      const items = await rewardsClient.pendingBudgets(controller.signal);
      if (!controller.signal.aborted) setBudgets(items);
    } catch {
      if (!controller.signal.aborted) setError('تعذر عرض الميزانيات. تحقّق من التكليف ثم أعد التحميل.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function approve(budget: ReviewBudget) {
    if (busy || selected !== budget.budgetId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const token = await getCsrfToken();
      if (pending.current?.signal.aborted) return;
      await rewardsClient.approveBudget(budget, token);
      setBudgets(list => list?.filter(item => item.budgetId !== budget.budgetId));
      setNotice('تم اعتماد سقف الميزانية دون تنشيط الحملة أو صرف نقاط.');
    } catch (err) {
      setBudgets(undefined);
      const status = (err as { status?: number }).status;
      setError(status === 409 ? 'تغيّرت الميزانية أو سبق اعتمادها. أعد تحميل القائمة.'
        : status === 403 ? 'لا يمكن اعتماد هذه الميزانية. تحقّق من التكليف وصلاحية الجلسة.'
          : 'تعذر تأكيد الاعتماد. أعد تحميل القائمة قبل المحاولة مرة أخرى.');
    } finally {
      setBusy(false);
      setSelected('');
    }
  }

  return <section aria-label="المراجعة المالية للمكافآت" className="space-y-3 rounded-2xl bg-indigo-50 p-4 text-sm">
    <h3 className="text-base font-black text-indigo-950">المراجعة المالية للمكافآت</h3>
    <p>تظهر مسودات المنصة التي أنشأها شخص آخر. الاعتماد يخص السقف المعروض فقط ولا يمنح نقاطًا.</p>
    <button type="button" disabled={busy} className={action} onClick={load}>
      {busy ? 'جارٍ التحقق…' : 'تحميل الميزانيات المعلّقة'}
    </button>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {budgets?.length === 0 && <p>لا توجد ميزانيات بانتظار اعتمادك.</p>}
    {budgets?.map(b => <article key={b.budgetId} className="space-y-2 break-words rounded-xl bg-white p-3">
      <h4 className="font-bold">{b.title} · <bdi>{b.code}</bdi></h4>
      <p>الإصدار {b.revision} · السقف <bdi>{b.apCap} AP</bdi></p>
      <p className="break-all text-xs text-slate-600">رقم الميزانية <bdi>{b.budgetId}</bdi></p>
      {selected === b.budgetId ? <div className="flex flex-wrap gap-2">
        <button type="button" className={action} disabled={busy} onClick={() => approve(b)}>
          تأكيد اعتماد {b.apCap} AP
        </button>
        <button type="button" className="cursor-pointer p-2" disabled={busy} onClick={() => setSelected('')}>إلغاء</button>
      </div> : <button type="button" className="cursor-pointer py-2 font-bold text-indigo-700"
        disabled={busy || !!selected} onClick={() => { setSelected(b.budgetId); setNotice(''); }}>مراجعة السقف</button>}
    </article>)}
  </section>;
}
