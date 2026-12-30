import { AppealInbox } from './AppealInbox';
import { RedemptionReviewPanel } from './RedemptionReviewPanel';
import { useEffect, useState } from 'react';
import { normalizeArabicIndicDigits } from '../../auth/utils/identify-login-input';
import { useAuth } from '../../auth/state/AuthProvider';
import { budgetSummary, rewardsClient, type BudgetReview, type CampaignDraft, type RewardsOverview } from '../api/rewards-client';

const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';
const action = 'cursor-pointer rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-60';
const field = 'mt-1 block w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2';
const status: Record<string, string> = { draft: 'مسودة', active: 'نشطة', paused: 'متوقفة', ended: 'منتهية' };
const funding: Record<string, string> = { platform: 'المنصة', school: 'المدرسة', education: 'تعليمي', promo: 'ترويجي' };
const kinds: Record<string, string> = {
  grant: 'منح', reserve: 'حجز', release: 'تحرير', spend: 'صرف', expire: 'انتهاء', reversal: 'عكس', adjustment: 'تعديل',
};

function wholeNumber(raw: string) {
  const value = normalizeArabicIndicDigits(raw.trim());
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}

function BudgetEstimate({ cap }: { cap: number }) {
  const [people, setPeople] = useState('');
  const [awards, setAwards] = useState('');
  const [points, setPoints] = useState('');
  const count = wholeNumber(people);
  const limit = wholeNumber(awards);
  const amount = wholeNumber(points);
  const total = count && limit && amount !== null
    ? BigInt(count) * BigInt(limit) * BigInt(amount) : null;
  const remaining = total === null ? null : BigInt(cap) - total;
  return <details className="mb-4 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm">
    <summary className="cursor-pointer font-bold text-indigo-900">تقدير كفاية الميزانية قبل الحفظ</summary>
    <p className="my-2">أدخل تقديرك لقاعدة واحدة. لا نتحقق هنا من أهلية الطلاب ولا نحفظ هذه الأرقام.</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <label>عدد المشاركين المتوقع<input className={field} inputMode="numeric" value={people}
        onChange={event => setPeople(event.target.value)} /></label>
      <label>أقصى مرات المنح للفرد<input className={field} inputMode="numeric" value={awards}
        onChange={event => setAwards(event.target.value)} /></label>
      <label>نقاط AP لكل مرة<input className={field} inputMode="numeric" value={points}
        onChange={event => setPoints(event.target.value)} /></label>
    </div>
    <div role="status" className="mt-3 break-words">
      {total !== null && remaining !== null ? <>
        <p>أقصى تكلفة متوقعة · <bdi dir="ltr">{count} × {limit} × {amount} = {total.toString()} AP</bdi></p>
        {remaining < 0n
          ? <strong className="text-red-800">العجز المتوقع <bdi>{(-remaining).toString()} AP</bdi></strong>
          : <strong>المتبقي المتوقع <bdi>{remaining.toString()} AP</bdi></strong>}
      </> : people && awards && points
        ? 'أدخل أعدادًا صحيحة موجبة للمشاركين والمرات، ونقاطًا صحيحة تبدأ من صفر ضمن النطاق المسموح.'
        : 'أكمل الحقول الثلاثة لعرض التقدير.'}
    </div>
  </details>;
}

function DraftForm({ saved, campaigns }: { saved: () => void; campaigns: RewardsOverview['campaigns'] }) {
  const { getCsrfToken } = useAuth();
  const [draft, setDraft] = useState<CampaignDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setError('');
    try {
      await rewardsClient.saveDraft(draft, await getCsrfToken());
      saved();
    } catch {
      setError('تعذر تأكيد الحفظ. حدّث القائمة للتحقق من الرمز قبل إعادة المحاولة.');
    } finally {
      setBusy(false);
    }
  }

  return <form className={card} onSubmit={event => {
    event.preventDefault();
    if (draft) return;
    const data = new FormData(event.currentTarget);
    const title = String(data.get('title')).trim();
    const code = String(data.get('code')).trim();
    const apCap = wholeNumber(String(data.get('cap') ?? ''));
    if (!title || !code || apCap === null) {
      setError('أدخل اسمًا ورمزًا وسقفًا صحيحًا غير سالب.');
      return;
    }
    if (campaigns.some(item => item.code === code)) {
      setError('رمز الحملة مستخدم بالفعل.');
      return;
    }
    setError('');
    setDraft({ title, code, apCap });
  }}>
    <h2 className="text-lg font-bold">مسودة حملة للمنصة</h2>
    <p className="my-2 text-sm text-slate-600">المعاينة والحفظ لا يفعّلان الحملة ولا يمنحان نقاطًا.</p>
    <fieldset hidden={!!draft} disabled={!!draft}>
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        <label>اسم الحملة<input className={field} name="title" required maxLength={150} /></label>
        <label>رمز الحملة<input className={field} name="code" required maxLength={60} /></label>
        <label>سقف الميزانية AP<input className={field} name="cap" inputMode="numeric" required /></label>
      </div>
      <button className={action} type="submit">معاينة المسودة</button>
    </fieldset>
    {draft && <div>
      <p className="mb-3 break-words">{draft.title} · <bdi>{draft.code}</bdi> · تمويل المنصة · السقف <bdi>{draft.apCap} AP</bdi></p>
      <BudgetEstimate cap={draft.apCap} />
      <button className={action} type="button" disabled={busy} onClick={save}>{busy ? 'جارٍ الحفظ…' : 'حفظ المسودة'}</button>
      <button className="cursor-pointer p-3 text-indigo-700" type="button" disabled={busy}
        onClick={() => { setDraft(null); setError(''); }}>تعديل قبل الحفظ</button>
    </div>}
    {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
  </form>;
}

function Reconcile({ id, budget = false }: { id: string; budget?: boolean }) {
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  return <div>
    <button className="cursor-pointer py-2 font-bold text-indigo-700" disabled={busy} onClick={async () => {
      setBusy(true);
      setResult('');
      try {
        setResult(await (budget ? rewardsClient.reconcileBudget(id) : rewardsClient.reconcileAccount(id)));
      } catch {
        setResult('تعذر فحص التسوية. أعد المحاولة.');
      } finally {
        setBusy(false);
      }
    }}>{busy ? 'جارٍ الفحص…' : budget ? 'فحص تسوية الميزانية' : 'فحص تسوية الحساب'}</button>
    <p role="status">{result}</p>
  </div>;
}

function BudgetReviewPanel({ data }: { data: RewardsOverview }) {
  const [reports, setReports] = useState<BudgetReview[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const campaigns = new Map(data.campaigns.map(c => [c.id, c]));
  const budgets = new Map(data.activity.budgets.map(b => [b.id, b]));
  const flagged = reports?.filter(r => !r.consistent || !r.withinCap) ?? [];

  async function checkAll() {
    setBusy(true);
    setReports(undefined);
    setError('');
    try {
      const rows = await rewardsClient.reconcileBudgets();
      if (rows.length !== budgets.size || new Set(rows.map(r => r.budgetId)).size !== budgets.size ||
          rows.some(r => !budgets.has(r.budgetId))) {
        setError('تغيّرت قائمة الميزانيات. حدّث القائمة قبل إعادة الفحص.');
        return;
      }
      setReports(rows);
    } catch {
      setError('تعذر فحص الميزانيات. أعد المحاولة.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="mt-3 rounded-xl bg-indigo-50 p-3 text-sm">
    <button type="button" disabled={busy} className={action} onClick={checkAll}>
      {busy ? 'جارٍ الفحص…' : 'فحص كل الميزانيات'}
    </button>
    <p className="mt-2">يقارن الفحص المصروف بسجل منح AP ويحسب المحجوز ضمن السقف. لا يعتمد ميزانية أو يصرف نقاطًا.</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {reports && <p role="status" className="mt-2 font-bold">{reports.length
      ? `آخر فحص · عدد الميزانيات ${reports.length} · تحتاج مراجعة ${flagged.length}`
      : 'لا توجد ميزانيات مسجلة.'}</p>}
    {flagged.map(r => {
      const budget = budgets.get(r.budgetId);
      const campaign = budget && campaigns.get(budget.campaignId);
      return <div key={r.budgetId} className="mt-2 break-words rounded-lg bg-amber-50 p-3 text-amber-950">
        <strong>{campaign?.title} · <bdi>{campaign?.code}</bdi></strong>
        <p className="break-all">الميزانية <bdi>{r.budgetId}</bdi></p>
        <p>{budgetSummary(r)}</p>
      </div>;
    })}
  </div>;
}

function Campaigns({ data }: { data: RewardsOverview }) {
  const grouped = new Map<string, RewardsOverview['activity']['budgets']>();
  for (const budget of data.activity.budgets) {
    const items = grouped.get(budget.campaignId) ?? [];
    items.push(budget);
    grouped.set(budget.campaignId, items);
  }
  return <section className={card}>
    <h2 className="text-lg font-bold">الحملات والميزانيات</h2>
    <BudgetReviewPanel data={data} />
    {!data.campaigns.length && <p>لا توجد حملات مسجلة.</p>}
    {data.campaigns.map(item => <article key={item.id} className="mt-3 break-words border-t pt-3">
      <h3 className="font-bold">{item.title} · <bdi>{item.code}</bdi> · {status[item.status] ?? item.status}</h3>
      {!grouped.has(item.id) && <p>لا توجد ميزانية مسجلة.</p>}
      {grouped.get(item.id)?.map(b => <div key={b.id} className="mt-2 rounded-xl bg-slate-50 p-3 text-sm">
        تمويل {funding[b.fundingSource] ?? b.fundingSource} · السقف {b.apCap} AP · المحجوز {b.apReserved} · المصروف {b.apSpent}
        {b.approvedAt && <p className="mt-2 font-semibold text-emerald-800">
          اعتُمد سقف هذه الميزانية في {new Date(b.approvedAt).toLocaleString('ar-EG')} · الاعتماد لا يفعّل الحملة
        </p>}
        <Reconcile id={b.id} budget />
      </div>)}
    </article>)}
  </section>;
}

const ruleEvents: Record<string, string> = {
  LessonQualified: 'تأهل الدرس',
  SkillMasteryChanged: 'تغيّر إتقان المهارة',
  AttemptFinalized: 'اكتمال المحاولة',
};

function conditionLabel(key: string, value: unknown) {
  if (key === 'minAccuracyPct' && typeof value === 'number') return `الحد الأدنى للدقة ${value}٪`;
  if (key === 'minEvidence' && value === true) return 'يشترط دليلًا على الإتقان';
  if (key === 'source' && value === 'learning') return 'المصدر هو نظام التعلّم';
  return `${key} = ${JSON.stringify(value)}`;
}

type DashboardData = Awaited<ReturnType<typeof rewardsClient.overview>>;

function RuleReview({ data }: { data: DashboardData }) {
  const campaigns = new Map(data.campaigns.map(item => [item.id, item.title]));
  const labels = { draft: 'مسودة', active: 'نشطة', archived: 'مؤرشفة' };
  return <section className={card} aria-label="مراجعة قواعد المكافآت">
    <h2 className="text-lg font-bold">قواعد المكافآت وإصداراتها</h2>
    <p className="mt-1 text-sm text-slate-600">هذه إعدادات القواعد المحفوظة. لا تعني أن الطالب حصل على النقاط.</p>
    {!data.killSwitch.enabled && <p className="text-sm font-bold text-amber-800">الإيقاف العام يسري حتى على القواعد النشطة.</p>}
    {!data.activity.rules.length && <p>لا توجد قواعد مسجلة.</p>}
    {data.activity.rules.map(rule => <details key={rule.id} className="mt-3 break-words border-t pt-3">
      <summary className="cursor-pointer font-bold">
        <bdi>{rule.code}</bdi> · الإصدار {rule.version} · {labels[rule.status]}
      </summary>
      <div className="mt-2 space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
        <p>الحدث · <bdi>{ruleEvents[rule.eventType] ?? rule.eventType}</bdi></p>
        <p>{rule.campaignId ? `الحملة · ${campaigns.get(rule.campaignId) ?? rule.campaignId}` : 'غير مرتبطة بحملة'}</p>
        <p>القيمة المحددة · <bdi>{rule.xpAmount} XP</bdi> · <bdi>{rule.apAmount} AP</bdi></p>
        <p>حد المستخدم · {rule.perUserLimit ?? 'غير محدد في القاعدة'}</p>
        {Object.entries(rule.conditions ?? {}).map(([key, value]) =>
          <p key={key} className="break-all"><bdi>{conditionLabel(key, value)}</bdi></p>)}
      </div>
    </details>)}
  </section>;
}

function Dashboard() {
  const [data, setData] = useState<DashboardData>();
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState('');
  function reload(message = '') {
    setNotice(message);
    setFailed(false);
    setData(undefined);
    setVersion(v => v + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    rewardsClient.overview(controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [version]);

  return <div dir="rtl" data-testid="rw3-admin" className="mx-auto max-w-5xl space-y-5 p-3 text-slate-800 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-black">المكافآت ونادي التميز</h1>
      <button className={action} disabled={!data && !failed} onClick={() => reload()}>تحديث القائمة</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {failed ? <p role="alert">تعذر تحميل بيانات المكافآت. تحقق من صلاحياتك وأعد التحديث.</p> :
      !data ? <p role="status">جارٍ تحميل المكافآت…</p> : <>
        <div className="rounded-2xl bg-indigo-50 p-4">
          <strong>{data.killSwitch.enabled ? 'منح النقاط الجديدة متاح' : 'منح النقاط الجديدة متوقف'}</strong>
          {data.killSwitch.reason && <p className="break-words">{data.killSwitch.reason === 'pending owner activation authorization'
            ? 'بانتظار موافقة المالك على التفعيل' : data.killSwitch.reason}</p>}
          <p>نقاط الخبرة XP ونقاط المكافآت AP منفصلة عن الدرجات الدراسية. فحص التسوية للقراءة فقط.</p>
        </div>
        <Campaigns data={data} />
        <AppealInbox review />
        <RuleReview data={data} />
        <DraftForm campaigns={data.campaigns} saved={() => reload('حُفظت المسودة دون تنشيط.')} />
        <section className={card}>
          <h2 className="text-lg font-bold">سجل XP وAP · آخر 30 حركة</h2>
          {!data.activity.entries.length && <p>لا توجد حركات مسجلة.</p>}
          {data.activity.entries.map((e,index) => <article key={e.id} className="mt-3 border-t pt-3 text-sm">
            <strong>{kinds[e.entryType] ?? e.entryType} <bdi dir="ltr">{e.signedDelta} {e.currency.toUpperCase()}</bdi></strong>
            {' · '}{new Date(e.createdAt).toLocaleString('ar-EG')}
            <p className="break-all text-slate-600">الحساب <bdi dir="ltr">{e.accountId}</bdi></p>
            <Reconcile id={e.accountId} />
            {data.activity.entries.findIndex(entry=>entry.accountId===e.accountId)===index&&<RedemptionReviewPanel key={e.accountId} accountId={e.accountId}/>}
          </article>)}
        </section>
      </>}
  </div>;
}

export default function RewardsAdminPage() {
  const { user, loading } = useAuth();
  if (loading) return <p>جارٍ التحقق…</p>;
  if (!user?.roles.includes('admin')) return <p role="alert">هذه اللوحة لمدير المنصة فقط.</p>;
  return <Dashboard key={user.id} />;
}
