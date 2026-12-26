import { KeyRound, Loader2, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AiRequestError, aiClient } from '../api/ai-client';
import type { AiProvider, AiProviderCredential } from '../api/ai-types';

interface Props {
  actorId: string;
  provider: AiProvider;
  providerLabel: string;
  getCsrfToken: () => Promise<string>;
  onChanged?: () => void;
}

interface PendingCreate { requestId: string; label: string; priority: number; }

interface DraftRow {
  label: string;
  priority: number;
  enabled: boolean;
}

export function AiProviderCredentialsPanel({ actorId, provider, providerLabel, getCsrfToken, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AiProviderCredential[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Partial<DraftRow> & { expectedUpdatedAt?: string }>>({});
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const pendingStorageKey = 'ai-credential-create:' + actorId + ':' + provider;
  const [pendingConflict, setPendingConflict] = useState(false);
  const [pending, setPending] = useState<PendingCreate | null>(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(pendingStorageKey) || 'null') as PendingCreate | null;
      return value && typeof value.requestId === 'string' && typeof value.label === 'string' && Number.isInteger(value.priority) ? value : null;
    } catch { return null; }
  });
  const pendingRef = useRef(pending);
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  const rememberPending = useCallback((value: PendingCreate | null) => {
    try {
      if (value) sessionStorage.setItem(pendingStorageKey, JSON.stringify(value));
      else sessionStorage.removeItem(pendingStorageKey);
    } catch {
      if (value) return false; // Do not dispatch a write that cannot be reconciled after reload.
    }
    pendingRef.current = value;
    setPending(value);
    setPendingConflict(false);
    return true;
  }, [pendingStorageKey]);
  const [newLabel, setNewLabel] = useState(pending?.label ?? '');
  const [newApiKey, setNewApiKey] = useState('');
  const [newPriority, setNewPriority] = useState(pending?.priority ?? 100);
  const loadSeqRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await aiClient.providerCredentials(provider, controller.signal);
      if (seq !== loadSeqRef.current || controller.signal.aborted) return;
      const list = res.items || [];
      setItems(list);
      if (pendingRef.current && list.some(row => row.id === pendingRef.current?.requestId)) {
        rememberPending(null);
        setNewLabel('');
        setNewPriority(100);
        setNewApiKey('');
        setNotice('تم التحقق من حفظ المفتاح دون تكرار.');
        onChangedRef.current?.();
      }
      setDrafts(prev => Object.fromEntries(list.filter(row => prev[row.id]).map(row => [row.id, prev[row.id]])));
      setConfirmDeleteId((prev) => (prev && list.some((row) => row.id === prev) ? prev : ''));
      return list;
    } catch {
      if (seq === loadSeqRef.current && !controller.signal.aborted) {
        setError('تعذر تحميل المفاتيح');
      }
    } finally {
      if (seq === loadSeqRef.current && !controller.signal.aborted) setLoading(false);
    }
  }, [provider, rememberPending]);

  useEffect(() => {
    if (!open) {
      loadAbortRef.current?.abort();
      loadSeqRef.current += 1;
      setNewApiKey('');
      setConfirmDeleteId('');
      return;
    }
    void load();
    return () => {
      loadAbortRef.current?.abort();
      loadSeqRef.current += 1;
    };
  }, [open, load]);

  function validPriority(value: number): number | null {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) return null;
    return parsed;
  }

  function patchDraft(id: string, patch: Partial<DraftRow>) {
    setDrafts((prev) => {
      const row = items.find(item => item.id === id);
      if (!row) return prev;
      const current = prev[id] ?? { expectedUpdatedAt: row.updatedAt };
      return { ...prev, [id]: { ...current, ...patch } };
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const label = newLabel.trim();
    const apiKey = newApiKey.trim();
    const priority = validPriority(newPriority);
    if (!label || !apiKey) return;
    if (apiKey.length < 8 || /\s/.test(apiKey)) {
      setError('يجب ألا يقل المفتاح عن 8 أحرف وألا يحتوي على مسافات.');
      return;
    }
    if (priority === null) {
      setError('الأولوية يجب أن تكون عددًا صحيحًا بين 1 و1000.');
      return;
    }
    const receipt = pendingRef.current ?? { requestId: crypto.randomUUID(), label, priority };
    setNewApiKey('');
    if (!rememberPending(receipt)) { setError('تعذر حفظ معرّف الطلب الآمن. لم يُرسل المفتاح.'); return; }
    setBusyKey('create');
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      const res = await aiClient.createProviderCredential(provider, { ...receipt, apiKey }, csrf);
      if (res.credential.id !== receipt.requestId) throw new Error('Unconfirmed receipt');
      rememberPending(null);
      setNewApiKey('');
      setNewLabel('');
      setNewPriority(100);
      setNotice('تمت إضافة المفتاح مشفّرًا بنجاح.');
      await load();
      onChangedRef.current?.();
    } catch (err) {
      const list = await load();
      if (err instanceof AiRequestError && err.status === 409) {
        setNotice('');
        setPendingConflict(Boolean(list) && !list?.some(row => row.id === receipt.requestId));
        setError('تعارض طلب الإضافة. تحقق من المفتاح المسجل؛ لم يُحفظ مفتاح جديد.');
      } else if (!list?.some(row => row.id === receipt.requestId)) {
        setError('تعذر تأكيد الإضافة. تحقق من القائمة، أو أعد إدخال المفتاح نفسه لإعادة المحاولة بنفس الطلب.');
      }
    } finally {
      setBusyKey('');
    }
  }

  async function handleUpdate(row: AiProviderCredential) {
    const draft = { label: row.label, priority: row.priority, enabled: row.enabled, ...drafts[row.id] };
    const label = draft.label.trim();
    const priority = validPriority(draft.priority);
    if (!label || priority === null) {
      setError('تحقق من الاسم والأولوية (عدد صحيح بين 1 و1000).');
      return;
    }
    setBusyKey(`save:${row.id}`);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      await aiClient.updateProviderCredential(provider, row.id, {
        label,
        priority,
        enabled: draft.enabled,
        resetFailures: false,
        expectedUpdatedAt: draft.expectedUpdatedAt ?? row.updatedAt,
      }, csrf);
      setDrafts(prev => { const next = { ...prev }; delete next[row.id]; return next; });
      setNotice('تم حفظ تعديلات المفتاح.');
      await load();
      onChangedRef.current?.();
    } catch (err) {
      if (err instanceof AiRequestError && err.status === 409) {
        const list = await load();
        const latest = list?.find(item => item.id === row.id);
        if (latest) setDrafts(prev => ({ ...prev, [row.id]: { ...prev[row.id], expectedUpdatedAt: latest.updatedAt } }));
        setError('تغيّر المفتاح. مسودتك محفوظة؛ راجعها قبل إعادة الحفظ.');
      } else setError('تعذر تحديث المفتاح');
    } finally {
      setBusyKey('');
    }
  }

  async function handleResetFailures(row: AiProviderCredential) {
    setBusyKey(`reset:${row.id}`);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      const res = await aiClient.updateProviderCredential(provider, row.id, {
        label: row.label,
        priority: row.priority,
        enabled: row.enabled,
        resetFailures: true,
        expectedUpdatedAt: row.updatedAt,
      }, csrf);
      // Reset can advance only a draft based on the exact persisted row being reset.
      setDrafts(prev => prev[row.id]?.expectedUpdatedAt === row.updatedAt ? ({ ...prev, [row.id]: { ...prev[row.id], expectedUpdatedAt: res.credential.updatedAt } }) : prev);
      setNotice('تم تصفير الأعطال والتهدئة للمفتاح.');
      await load();
      onChangedRef.current?.();
    } catch {
      await load(); setError('تعذر تصفير أعطال المفتاح؛ راجع البيانات الحالية.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleDelete(id: string) {
    setBusyKey(`delete:${id}`);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      await aiClient.deleteProviderCredential(provider, id, csrf);
      setConfirmDeleteId('');
      setNotice('تم حذف المفتاح.');
      await load();
      onChangedRef.current?.();
    } catch {
      setError('تعذر حذف المفتاح؛ تحقق من القائمة.');
    } finally {
      setBusyKey('');
    }
  }

  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <button
        type="button"
        data-testid={`toggle-keys-${provider}`}
        aria-expanded={open}
        onClick={() => { setNewApiKey(''); setOpen((v) => !v); }}
        className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-50"
      >
        <KeyRound size={14} className="text-indigo-600" />
        <span>إدارة المفاتيح ({providerLabel})</span>
      </button>

      {open ? (
        <div data-testid={`keys-panel-${provider}`} className="mt-3 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
          <p className="text-[11px] font-bold text-slate-600">
            تُشفَّر المفاتيح على الخادم (AES-256-GCM) ويظهر التلميح فقط بعد الحفظ. تُدَوَّر تلقائيًا عند خطأ 429 أو 401/403.
          </p>

          {error ? <div role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{error}</div> : null}
          {notice ? <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">{notice}</div> : null}

          <form onSubmit={(e) => void handleCreate(e)} className="grid gap-2 rounded-xl border bg-white p-3 sm:grid-cols-[1fr_1.4fr_88px_auto] sm:items-end">
            <label className="space-y-1">
              <span className="text-[11px] font-black text-slate-700">الاسم</span>
              <input
                aria-label={`اسم مفتاح جديد ${providerLabel}`}
                value={newLabel}
                disabled={Boolean(pending) || Boolean(busyKey)}
                maxLength={80}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="مفتاح أساسي"
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-black text-slate-700">مفتاح API</span>
              <input
                aria-label={`مفتاح API جديد ${providerLabel}`}
                type="password"
                autoComplete="off"
                value={newApiKey}
                disabled={Boolean(busyKey)}
                onChange={(e) => setNewApiKey(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-black text-slate-700">الأولوية</span>
              <input
                aria-label={`أولوية مفتاح جديد ${providerLabel}`}
                type="number"
                min={1}
                max={1000}
                value={newPriority}
                disabled={Boolean(pending) || Boolean(busyKey)}
                onChange={(e) => setNewPriority(Number(e.target.value))}
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
              />
            </label>
            <button
              type="submit"
              disabled={Boolean(busyKey) || !newLabel.trim() || !newApiKey.trim()}
              className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-black text-white disabled:opacity-40"
            >
              {busyKey === 'create' ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              {pending ? 'إعادة محاولة الطلب نفسه' : 'إضافة'}
            </button>
          </form>

          {pending ? <button type="button" disabled={Boolean(busyKey)} onClick={() => void load()} className="text-xs font-bold text-indigo-700">التحقق من حفظ الطلب</button> : null}
          {pendingConflict && pending ? <button type="button" disabled={Boolean(busyKey)} onClick={() => { rememberPending(null); setNewLabel(''); setNewApiKey(''); setNewPriority(100); }} className="ms-3 text-xs font-bold text-rose-700">إنهاء الطلب المتعارض وبدء طلب جديد</button> : null}
          {loading ? (
            <div className="py-3 text-center text-xs font-bold text-slate-500">جاري تحميل المفاتيح...</div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white px-3 py-3 text-center text-xs font-bold text-slate-500">
              لا توجد مفاتيح مضافة لهذا المزوّد بعد (يُستخدم إعداد الخادم إن وجد).
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((row) => {
                const draft = { label: row.label, priority: row.priority, enabled: row.enabled, ...drafts[row.id] };
                const cooling = Boolean(row.cooldownUntil && new Date(row.cooldownUntil).getTime() > Date.now());
                return (
                  <div key={row.id} data-testid={`cred-row-${row.id}`} className="space-y-2 rounded-xl border bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span dir="ltr" className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-black text-slate-800">{row.keyHint}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${row.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                          {row.enabled ? 'مفعّل' : 'معطّل'}
                        </span>
                        {cooling ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-black text-amber-800">فترة تهدئة</span>
                        ) : null}
                      </div>
                      <span className="text-[11px] font-bold text-slate-500">
                        أخطاء: {row.failureCount}
                      </span>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-[1fr_84px_auto] sm:items-center">
                      <input
                        aria-label={`تعديل اسم ${row.keyHint}`}
                        disabled={Boolean(busyKey)}
                        value={draft.label}
                        maxLength={80}
                        onChange={(e) => patchDraft(row.id, { label: e.target.value })}
                        className="rounded-lg border px-2.5 py-1.5 text-xs"
                      />
                      <input
                        aria-label={`تعديل أولوية ${row.keyHint}`}
                        type="number"
                        min={1}
                        max={1000}
                        disabled={Boolean(busyKey)}
                        value={draft.priority}
                        onChange={(e) => patchDraft(row.id, { priority: Number(e.target.value) })}
                        className="rounded-lg border px-2.5 py-1.5 text-xs"
                      />
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-black text-slate-700">
                        <input
                          type="checkbox"
                          disabled={Boolean(busyKey)}
                          checked={draft.enabled}
                          onChange={(e) => patchDraft(row.id, { enabled: e.target.checked })}
                        />
                        نشط
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(busyKey) || !draft.label.trim()}
                        onClick={() => void handleUpdate(row)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-black text-white disabled:opacity-40"
                      >
                        <Save size={12} /> حفظ
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => void handleResetFailures(row)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-black text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <RotateCcw size={12} /> تصفير الأعطال
                      </button>
                      {confirmDeleteId === row.id ? (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() => void handleDelete(row.id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-black text-white disabled:opacity-40"
                          >
                            تأكيد الحذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId('')}
                            className="cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-black text-slate-600"
                          >
                            إلغاء
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => setConfirmDeleteId(row.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-black text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                        >
                          <Trash2 size={12} /> حذف
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
