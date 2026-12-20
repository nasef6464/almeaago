import { useEffect, useState } from 'react';
import { questionBankClient, type QuestionCollection } from '../api/questionbank-client';
import { collectionSavePayload, collectionSaveFailure } from '../utils/collectionSave';

const inputStyle = 'w-full rounded-xl border bg-white p-2.5 text-sm';
const buttonStyle = 'rounded-xl bg-indigo-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50';
const colors: Record<QuestionCollection['color'], string> = {
  blue: 'أزرق', red: 'أحمر', green: 'أخضر', gray: 'رمادي', violet: 'بنفسجي',
};
const visibility = {
  showPractice: 'التدريبات', showSkills: 'المهارات', showExams: 'الاختبارات', showMocks: 'المحاكيات', showLibrary: 'المكتبة',
} as const;
const emptyRule = { source: '', year: null };
const empty = (pathId: string, subjectId: string): QuestionCollection => ({
  id: '', pathId, subjectId, name: '', description: '', color: 'blue', sortOrder: 0, isArchived: false, questionCount: 0,
  showPractice: false, showSkills: false, showExams: false, showMocks: false, showLibrary: false,
});

export function useQuestionCollections(pathId: string, subjectId: string, scopeVersion: number) {
  const key = `${pathId}:${subjectId}:${scopeVersion}`;
  const [state, setState] = useState({ key: '', items: [] as QuestionCollection[], error: '' });
  useEffect(() => {
    if (!pathId || !subjectId) return;
    const controller = new AbortController();
    questionBankClient.collections(pathId, subjectId, controller.signal).then(
      result => { if (!controller.signal.aborted) setState({ key, items: result.items, error: '' }); },
      () => { if (!controller.signal.aborted) setState({ key, items: [], error: 'تعذر تحميل بنوك المادة.' }); },
    );
    return () => controller.abort();
  }, [pathId, subjectId, key]);
  return state.key === key
    ? { ...state, loading: false }
    : { items: [] as QuestionCollection[], error: '', loading: Boolean(pathId && subjectId) };
}

export function CollectionsManager({ pathId, subjectId, collections, loading = false, loadError = '', onRetry, getCsrf, onSaved, paths = [], subjects = [], onSelectScope }: {
  pathId: string; subjectId: string; collections: QuestionCollection[];
  loading?: boolean; loadError?: string; onRetry?: () => void;
  getCsrf: () => Promise<string>; onSaved: () => void;
  paths?: Array<{ id: string; name: string }>;
  subjects?: Array<{ id: string; pathId: string; name: string }>;
  onSelectScope?: (pathId: string, subjectId: string) => void;
}) {
  const [form, setForm] = useState(() => empty(pathId, subjectId));
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const rule = form.rule ?? emptyRule;
  const invalidYear = rule.year !== null && (!Number.isInteger(rule.year) || rule.year < 1900 || rule.year > 2200);
  const sortOrder = form.sortOrder ?? 0;
  const invalidSortOrder = !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 1000000;
  const availableSubjects = pathId ? subjects.filter(s => s.pathId === pathId) : subjects;
  if (!pathId || !subjectId) {
    return (
      <div className="space-y-3" data-testid="collections-scope-prompt">
        <p className="text-sm font-bold text-slate-700">اختر المسار والمادة لفتح إدارة البنوك والتجميعات:</p>
        {onSelectScope && paths.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-bold text-slate-600">المسار
              <select aria-label="اختر المسار لإدارة البنوك" className={inputStyle} value={pathId} onChange={e => onSelectScope(e.target.value, '')}>
                <option value="">اختر المسار...</option>
                {paths.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-600">المادة
              <select aria-label="اختر المادة لإدارة البنوك" className={inputStyle} value={subjectId} disabled={!pathId} onChange={e => onSelectScope(pathId, e.target.value)}>
                <option value="">اختر المادة...</option>
                {availableSubjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          </div>
        ) : null}
      </div>
    );
  }
  async function save() {
    if (busy || !form.name.trim() || invalidYear || invalidSortOrder) return;
    setBusy(true); setStatus('');
    try {
      const payload = collectionSavePayload({ ...form, rule }, collections.find(c => c.id === form.id));
      const { item } = await questionBankClient.saveCollection(payload, await getCsrf());
      setForm(item);
      setStatus('تم حفظ البنك وإعدادات ظهوره.');
      onSaved();
    } catch (error) { setStatus(collectionSaveFailure(error, form.showLibrary === true)); }
    finally { setBusy(false); }
  }
  return <div className="space-y-3">
    {loading ? (
      <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600">
        جاري تحميل بنوك المادة...
      </p>
    ) : null}
    {loadError ? (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
        <span>{loadError}</span>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100">
            إعادة المحاولة
          </button>
        ) : null}
      </div>
    ) : null}
    <label className="block">إدارة بنوك المادة
      <select className={inputStyle} disabled={busy} value={form.id} onChange={e => {
        setForm(collections.find(x => x.id === e.target.value) ?? empty(pathId, subjectId)); setStatus('');
      }}>
        <option value="">إضافة بنك جديد</option>
        {collections.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </label>
    <div className="grid gap-2 sm:grid-cols-2">
      <label>اسم البنك<input className={inputStyle} value={form.name} maxLength={80} disabled={busy}
        onChange={e => setForm({ ...form, name: e.target.value })} /></label>
      <label>لون الوسم<select className={inputStyle} value={form.color} disabled={busy}
        onChange={e => setForm({ ...form, color: e.target.value as QuestionCollection['color'] })}>
        {Object.entries(colors).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
    </div>
    <p className="text-xs font-bold text-slate-600" data-testid="collection-lifecycle-summary">
      {form.id ? <>العدد الفريد: {form.questionCount ?? 0} سؤال · الحالة: {form.isArchived ? 'مؤرشف' : 'نشط'}</> : 'بنك جديد — يحسب العدد الفريد بعد الحفظ من العضوية الفعلية.'}
    </p>
    <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
      <label>وصف البنك (اختياري)<textarea className={inputStyle} rows={2} maxLength={500} value={form.description ?? ''} disabled={busy}
        onChange={e => setForm({ ...form, description: e.target.value })} /></label>
      <label>ترتيب البنك<input className={inputStyle} type="number" min={0} max={1000000} step={1} value={sortOrder} disabled={busy}
        onChange={e => setForm({ ...form, sortOrder: e.target.value === '' ? 0 : Number(e.target.value) })} />
        {invalidSortOrder && <span role="alert" className="text-xs text-red-700">أدخل ترتيبًا صحيحًا من 0 إلى 1000000.</span>}
      </label>
    </div>
    <fieldset className="space-y-2 rounded-xl border p-3" disabled={busy}>
      <legend>إضافة الأسئلة تلقائيًا</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        <label>مصدر السؤال المطابق<input className={inputStyle} maxLength={160} value={rule.source}
          onChange={e => setForm({ ...form, rule: { ...rule, source: e.target.value } })} /></label>
        <label>سنة المصدر المطابقة<input className={inputStyle} type="number" min={1900} max={2200} step={1}
          value={rule.year ?? ''} onChange={e => setForm({ ...form, rule: { ...rule, year: e.target.value ? Number(e.target.value) : null } })} /></label>
      </div>
      <p className="text-xs text-slate-600">لو ملأت الحقلين، لازم السؤال يطابق المصدر والسنة معًا. لو تركتهما فارغين، يبقى البنك يدويًا فقط. للإضافة أو الاستبعاد يدويًا، حدِّد الأسئلة من قائمة المركز.</p>
      {invalidYear && <p role="alert" className="text-xs text-red-700">أدخل سنة صحيحة من 1900 إلى 2200.</p>}
    </fieldset>
    <fieldset className="flex flex-wrap gap-4 rounded-xl border p-3">
      <legend>أماكن العرض</legend>
      {Object.entries(visibility).map(([key, label]) => {
        const field = key as keyof typeof visibility;
        return <label key={key} className="flex items-center gap-2"><input type="checkbox" disabled={busy}
          checked={form[field] ?? false} onChange={e => setForm({ ...form, [field]: e.target.checked })} />{label}</label>;
      })}
    </fieldset>
    <p className="text-xs text-slate-600">تُحفظ إعدادات الظهور، دون نشر أي سؤال أو اختبار تلقائيًا.</p>
    <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
      <input type="checkbox" disabled={busy} checked={form.isArchived ?? false} onChange={e => setForm({ ...form, isArchived: e.target.checked })} />
      أرشفة البنك (تبقى الأسئلة والعضويات وتاريخ المحاولات، ويختفي من الاستهلاك حتى الاستعادة)
    </label>
    <button type="button" className={buttonStyle} disabled={busy || !form.name.trim() || invalidYear || invalidSortOrder} onClick={() => void save()}>حفظ البنك</button>
    <p role="status" className="text-sm">{status}</p>
  </div>;
}

export function QuestionCollectionChecks({ collections, ids, onChange, disabled = false }: {
  collections: QuestionCollection[]; ids: string[]; onChange: (ids: string[]) => void; disabled?: boolean;
}) {
  const available = collections.filter(c => !c.isArchived);
  return <fieldset disabled={disabled} className="rounded-xl border p-3">
    <legend className="px-1 text-sm font-bold">بنوك السؤال</legend>
    {available.some(c => c.rule) && <p className="mb-2 text-xs text-slate-600">هذه خانات الربط اليدوي فقط. العضوية التلقائية تظهر عند فلترة قائمة الأسئلة بالبنك.</p>}
    {available.length === 0 ? <p className="text-xs text-slate-600">لا توجد بنوك نشطة متاحة في هذا النطاق.</p> :
      <div className="flex flex-wrap gap-4">{available.map(c => <label className="flex items-center gap-2 text-sm" key={c.id}>
        <input type="checkbox" checked={ids.includes(c.id)} onChange={e =>
          onChange(e.target.checked ? [...ids, c.id] : ids.filter(id => id !== c.id))
        } />{c.name}
      </label>)}</div>}
  </fieldset>;
}

export function EditQuestionCollections({ questionId, pathId, subjectId, scopeVersion, getCsrf, onSaved }: {
  questionId: string; pathId: string; subjectId: string; scopeVersion: number;
  getCsrf: () => Promise<string>; onSaved: () => void;
}) {
  const { items, error } = useQuestionCollections(pathId, subjectId, scopeVersion);
  const [ids, setIDs] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    const ctrl = new AbortController();
    questionBankClient.questionCollections(questionId, ctrl.signal).then(
      r => { if (!ctrl.signal.aborted) { setIDs(r.collectionIds); setLoaded(true); } },
      () => { if (!ctrl.signal.aborted) setStatus('تعذر تحميل تصنيف السؤال.'); },
    );
    return () => ctrl.abort();
  }, [questionId]);
  async function save() {
    if (!loaded || error || busy) return;
    setBusy(true);
    try {
      await questionBankClient.setQuestionCollections(questionId, ids, await getCsrf());
      setStatus('تم تحديث بنوك السؤال.');
      onSaved();
    } catch { setStatus('تعذر تحديث بنوك السؤال.'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <QuestionCollectionChecks collections={items} ids={ids} onChange={setIDs} disabled={!!error || !loaded || busy} />
    <button type="button" className={buttonStyle} disabled={!!error || !loaded || busy} onClick={() => void save()}>حفظ بنوك السؤال</button>
    <p role="status" className="text-sm">{error || status}</p>
  </div>;
}
