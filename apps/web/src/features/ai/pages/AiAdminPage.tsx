import { Activity, Building2, BrainCircuit, CheckCircle2, FileSpreadsheet, FlaskConical, Gauge, Loader2, MessageCircleQuestion, RefreshCcw, Save, ShieldAlert, ShieldCheck, Sparkles, Timer, Volume2, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { AiRequestError, aiClient } from '../api/ai-client';
import type { AiAdminCopilotResult, AiAdminCopilotToolSpec, AiAdminReadiness, AiInteraction, AiProvider, AiProviderSetting, AiUsageSummary, SchoolAiQuotaRow } from '../api/ai-types';
import { ProviderDrafts } from './providerDrafts';
import { AiProviderCredentialsPanel } from '../components/AiProviderCredentialsPanel';

const labels: Record<AiProvider, string> = {
    gemini: 'Gemini', openrouter: 'OpenRouter', qwen: 'Qwen', deepseek: 'DeepSeek', openai: 'OpenAI', ollama: 'Ollama', lmstudio: 'LM Studio',
};
const cloudProviders = new Set<AiProvider>(['gemini', 'openrouter', 'qwen', 'deepseek', 'openai']);

export function AiAdminPage() {
    const auth = useAuth();
    if (auth.loading) return <main dir="rtl" className="p-10 text-center font-black">جاري تحميل إدارة الذكاء الاصطناعي...</main>;
    if (!auth.user || !auth.user.roles.includes('admin')) return <main dir="rtl" className="p-10 text-center font-black text-rose-700">هذه الشاشة لمدير المنصة فقط.</main>;
    return <AiAdminWorkspace key={auth.user.id} />;
}
function AiAdminWorkspace() {
    const { user, loading: authLoading, getCsrfToken } = useAuth();
    const [providers, setProviders] = useState<AiProviderSetting[]>([]);
    const [interactions, setInteractions] = useState<AiInteraction[]>([]);
    const [usage, setUsage] = useState<AiUsageSummary | null>(null);
    const [readiness, setReadiness] = useState<AiAdminReadiness | null>(null);
    const [copilotMessage, setCopilotMessage] = useState('ما أهم شيء يحتاج انتباهي الآن؟');
    const [copilotTools, setCopilotTools] = useState<AiAdminCopilotToolSpec[]>([]);
    const [copilotToolsError, setCopilotToolsError] = useState('');
    const [copilot, setCopilot] = useState<AiAdminCopilotResult | null>(null);
    const [busy, setBusy] = useState(true);
    const [saving, setSaving] = useState('');
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    const [reload, setReload] = useState(0);
    const [schoolQuotas, setSchoolQuotas] = useState<SchoolAiQuotaRow[]>([]);
    const [geminiLatency, setGeminiLatency] = useState<number | null>(null);
    const [isPinging, setIsPinging] = useState(false);
    const refreshSeqRef = useRef(0), providerDrafts = useRef(new ProviderDrafts()), initialized = useRef(false);
    async function refreshProvidersQuietly() {
        const seq = ++refreshSeqRef.current;
        try {
            const [p, r] = await Promise.all([aiClient.providers(), aiClient.readiness()]);
            if (seq !== refreshSeqRef.current) return;
            setProviders(providerDrafts.current.merge(p.items || []));
            setReadiness(r.readiness);
        } catch {
            // Keep existing panel state; the next manual refresh surfaces errors.
        }
    }

    async function resetSchoolUsage(schoolId: string) {
        setSaving('quota:' + schoolId);
        setError('');
        setNotice('');
        try {
            const csrf = await getCsrfToken();
            const res = await aiClient.resetSchoolQuota(schoolId, csrf);
            setSchoolQuotas(prev => prev.map(s => s.id === schoolId ? res.quota : s));
            setNotice(`تم تصفير استهلاك الذكاء الاصطناعي لمدرسة: ${res.quota.name || schoolId}`);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'تعذر تصفير استهلاك المدرسة');
        } finally {
            setSaving('');
        }
    }

    async function pingGemini() {
        setIsPinging(true);
        setError('');
        setNotice('');
        const start = performance.now();
        try {
            const csrf = await getCsrfToken();
            await aiClient.testProvider('gemini', csrf);
            const elapsed = Math.round(performance.now() - start);
            setGeminiLatency(elapsed);
            setNotice(`تم قياس استجابة Gemini بنجاح: ${elapsed} ms`);
            setReload(x => x + 1);
        } catch (e) {
            setGeminiLatency(null);
            setError(e instanceof Error ? e.message : 'تعذر الاتصال بمزود Gemini');
        } finally {
            setIsPinging(false);
        }
    }

    async function resetCircuitBreaker() {
        setSaving('reset-circuit');
        setError('');
        setNotice('');
        try {
            const csrf = await getCsrfToken();
            const res = await aiClient.resetCircuitBreakers(csrf);
            setProviders(providerDrafts.current.merge(res.items || []));
            setNotice('تمت إعادة ضبط دوائر حماية الأعطال (Circuit Breakers) في الخادم بنجاح.');
            setReload(x => x + 1);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'تعذر إعادة ضبط دوائر الأعطال');
        } finally {
            setSaving('');
        }
    }

    useEffect(() => {
        if (authLoading || !user || !user.roles.includes('admin')) return;
        const seq = ++refreshSeqRef.current;
        const c = new AbortController(); if (!initialized.current) setBusy(true); setError(''); setCopilotToolsError('');
        Promise.all([
            aiClient.providers(c.signal),
            aiClient.interactions(1, 50, c.signal),
            aiClient.usage(c.signal),
            aiClient.readiness(c.signal),
            aiClient.schoolQuotas(c.signal),
            aiClient.copilotTools(c.signal).then(
                (res) => ({ ok: true as const, tools: res.tools || [] }),
                (err) => ({ ok: false as const, message: err instanceof Error ? err.message : 'تعذر تحميل أدوات المساعد التشخيصي' }),
            ),
        ])
            .then(([p, i, u, r, q, t]) => {
                if (c.signal.aborted) return;
                initialized.current = true;
                if (seq === refreshSeqRef.current) setProviders(providerDrafts.current.merge(p.items || []));
                setInteractions(i.items || []);
                setUsage(u.usage);
                setReadiness(r.readiness);
                setSchoolQuotas(q.items || []);
                setCopilotTools(t.ok ? t.tools : []);
                setCopilotToolsError(t.ok ? '' : t.message);
            })
            .catch(e => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل إدارة الذكاء الاصطناعي') })
            .finally(() => { if (!c.signal.aborted) setBusy(false) });
        return () => c.abort();
    }, [authLoading, reload, user]);
    const summary = useMemo(() => ({
        enabled: (providers || []).filter(x => x.enabled).length,
        configured: (providers || []).filter(x => x.secretConfigured).length,
        today: usage?.today?.requestCount || 0,
        tokens: usage?.today?.totalTokens || 0,
        fallback: usage?.fallback24h || 0,
        errors: usage?.error24h || 0,
    }), [providers, usage]);
    const telemetry = useMemo(() => {
        const openCount = readiness?.openCircuits?.length || 0;
        const total24h = usage?.last24h || 0;
        const errors24h = usage?.error24h || 0;
        const availability = total24h > 0
            ? `${(((total24h - errors24h) / total24h) * 100).toFixed(2)}%`
            : '—';
        const chain = (providers || [])
            .filter(p => p.enabled)
            .sort((a, b) => a.priority - b.priority)
            .map(p => labels[p.provider] || p.provider)
            .join(' → ') || 'غير مفعّل';
        return { openCount, availability, total24h, errors24h, chain };
    }, [providers, readiness, usage]);
    function patch(provider: AiProvider, field: keyof AiProviderSetting, value: unknown) {
        const row = providers.find(item => item.provider === provider);
        if (row) providerDrafts.current.patch(row, field, value);
        setProviders(rows => rows.map(row => row.provider === provider ? { ...row, [field]: value } : row));
    }
    async function save(row: AiProviderSetting) {
        setSaving('save:' + row.provider); setError(''); setNotice('');
        try {
            const csrf = await getCsrfToken();
            const res = await aiClient.updateProvider(row.provider, {
                enabled: row.enabled, model: row.model.trim(), baseUrl: row.baseUrl.trim(), priority: Number(row.priority),
                maxOutputTokens: Number(row.maxOutputTokens), expectedRevision: row.revision,
            }, csrf);
            const merged = providerDrafts.current.saved(row, res.provider);
            setProviders(rows => rows.map(x => x.provider === row.provider ? merged : x));
            refreshSeqRef.current += 1;
            setNotice(`تم حفظ إعدادات ${labels[row.provider]}.`);
        } catch (e) {
            if (e instanceof AiRequestError && e.status === 409) {
                providerDrafts.current.refreshConflict(row.provider);
                await refreshProvidersQuietly();
                setError('تغيّرت إعدادات المزود. مسودتك محفوظة؛ راجعها قبل إعادة الحفظ.');
            } else setError('تعذر حفظ المزود');
        }
        finally { setSaving('') }
    }

    async function test(row: AiProviderSetting) {
        setSaving('test:' + row.provider); setError(''); setNotice('');
        const started = performance.now();
        try {
            const csrf = await getCsrfToken();
            const res = await aiClient.testProvider(row.provider, csrf);
            if (row.provider === 'gemini') {
                setGeminiLatency(Math.round(performance.now() - started));
            }
            setNotice(`اختبار ${labels[row.provider]} نجح عبر ${res.result.model}.`);
            setReload(x => x + 1);
        } catch (e) { setError(e instanceof Error ? e.message : 'تعذر اختبار المزود') }
        finally { setSaving('') }
    }

    async function askCopilot() {
        const message = copilotMessage.trim(); if (!message) return;
        setSaving('copilot'); setError(''); setNotice('');
        try {
            const csrf = await getCsrfToken();
            const res = await aiClient.copilot(message, csrf);
            setCopilot(res.result); setReadiness(res.result.readiness);
        } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تشغيل مساعد المدير') }
        finally { setSaving('') }
    }

    async function runCopilotTool(tool: AiAdminCopilotToolSpec) {
        setSaving(`tool:${tool.name}`); setError(''); setNotice('');
        try {
            const csrf = await getCsrfToken();
            const res = await aiClient.copilot('', csrf, { tool: tool.name, dryRun: tool.mode === 'dry_run' });
            setCopilot(res.result); setReadiness(res.result.readiness);
        } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تنفيذ أداة التشخيص') }
        finally { setSaving('') }
    }

    if (authLoading || busy) return <main dir="rtl" className="p-10 text-center font-black">جاري تحميل إدارة الذكاء الاصطناعي...</main>;
    if (!user || !user.roles.includes('admin')) return <main dir="rtl" className="p-10 text-center font-black text-rose-700">هذه الشاشة لمدير المنصة فقط.</main>;

    return <main dir="rtl" className="mx-auto max-w-7xl space-y-5">
        <header className="rounded-3xl bg-gradient-to-br from-indigo-950 to-slate-950 p-5 text-white sm:p-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="flex items-center gap-2 text-indigo-300"><BrainCircuit size={18} /><span className="text-xs font-black">AI DOMAIN</span></div><h1 className="mt-2 text-2xl font-black">إدارة المساعد الذكي</h1><p className="mt-2 max-w-3xl text-sm leading-7 text-slate-300">ترتيب مزودات fallback، حالة الدائرة، وحدود الإخراج. مفاتيح المزودات تبقى إعدادات خادم ولا تُعاد للمتصفح.</p></div><button type="button" onClick={() => setReload(x => x + 1)} className="inline-flex self-start items-center gap-2 rounded-xl border border-white/20 px-3 py-2 text-sm font-black"><RefreshCcw size={15} />تحديث</button></div>
        </header>

        {error ? <div role="alert" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{error}</div> : null}
        {notice ? <div className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">{notice}</div> : null}

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            {[
                ['مفعلة', summary.enabled], ['Runtime صريح', summary.configured], ['طلبات اليوم', summary.today], ['Tokens اليوم', summary.tokens], ['Fallback 24h', summary.fallback], ['أخطاء 24h', summary.errors],
            ].map(([label, value]) => <div key={String(label)} className="rounded-2xl border bg-white p-4 shadow-sm"><div className="text-2xl font-black">{Number(value).toLocaleString('en-US')}</div><div className="mt-1 text-xs font-bold text-gray-500">{label}</div></div>)}
        </section>

        <section className="grid gap-4 lg:grid-cols-[1fr_1.35fr]">
            <article data-testid="ai-readiness" className="rounded-3xl border bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><Gauge size={18} className="text-indigo-600" /><h2 className="font-black">جاهزية AI</h2></div><span className={`rounded-full px-3 py-1 text-xs font-black ${readiness?.status === 'ready' ? 'bg-emerald-50 text-emerald-700' : readiness?.status === 'degraded' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>{readiness?.status || '—'}</span></div>
                <div className="mt-4 grid grid-cols-2 gap-2 text-xs font-bold text-gray-600"><div className="rounded-xl bg-slate-50 p-3">اليوم <b>{readiness?.todayRequests || 0}</b> / {readiness?.globalDailyLimit || 0}</div><div className="rounded-xl bg-slate-50 p-3">حد المستخدم <b>{readiness?.userDailyLimit || 0}</b></div><div className="rounded-xl bg-slate-50 p-3">Configured <b>{readiness?.configuredProviders || 0}</b></div><div className="rounded-xl bg-slate-50 p-3">Open circuits <b>{readiness?.openCircuits?.length || 0}</b></div></div>
                <div className="mt-3 space-y-2">{(readiness?.notes || []).map(note => <div key={note} className="rounded-xl bg-amber-50 p-2.5 text-xs font-bold leading-6 text-amber-800">{note}</div>)}</div>
            </article>
            <article data-testid="ai-admin-copilot" className="rounded-3xl border bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2"><MessageCircleQuestion size={18} className="text-indigo-600" /><h2 className="font-black">مساعد المدير التشخيصي</h2></div>
                <p className="mt-1 text-xs font-bold leading-6 text-gray-500">قراءة وأدوات فحص مقيدة (Read / Dry-Run) فوق مؤشرات AI وOperations. لا ينفذ أي إجراء إداري أو مدمّر.</p>
                {copilotToolsError ? (
                    <div role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                        {copilotToolsError}
                    </div>
                ) : null}
                {copilotTools.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-2" data-testid="ai-copilot-tools">
                        {copilotTools.map(tool => (
                            <button
                                key={tool.name}
                                type="button"
                                onClick={() => void runCopilotTool(tool)}
                                disabled={saving === 'copilot' || saving.startsWith('tool:')}
                                title={tool.description}
                                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-black transition ${tool.mode === 'dry_run' ? 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'} disabled:opacity-50`}
                            >
                                {saving === `tool:${tool.name}` ? <Loader2 size={12} className="animate-spin" /> : null}
                                <span>{tool.title}</span>
                                <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] text-slate-500">{tool.mode === 'dry_run' ? 'Dry-Run' : 'Read'}</span>
                            </button>
                        ))}
                    </div>
                ) : null}
                <div className="mt-4 flex flex-col gap-2 sm:flex-row"><input aria-label="سؤال مساعد المدير" maxLength={800} value={copilotMessage} onChange={e => setCopilotMessage(e.target.value)} className="min-w-0 flex-1 rounded-xl border p-3 text-sm" /><button type="button" onClick={() => void askCopilot()} disabled={saving === 'copilot' || saving.startsWith('tool:') || !copilotMessage.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-sm font-black text-white disabled:opacity-40">{saving === 'copilot' ? <Loader2 size={16} className="animate-spin" /> : <Zap size={16} />}شخّص</button></div>
                {copilot ? <div className="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4"><div className="text-xs font-black text-indigo-700">{copilot.tool ? `${copilot.tool} · ${copilot.dryRun ? 'Dry-Run (تكلفة AI = 0)' : 'Deterministic Read (تكلفة AI = 0)'}` : copilot.usedFallback ? 'Trusted diagnostic fallback' : `AI · ${copilot.provider}`}</div><p className="mt-2 whitespace-pre-wrap text-sm font-bold leading-8 text-gray-800">{copilot.text}</p>{copilot.toolData && typeof copilot.toolData === 'object' ? (
                    <dl dir="ltr" data-testid="ai-copilot-tool-summary" className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-indigo-100 bg-white p-3 text-xs sm:grid-cols-3">
                        {Object.entries(copilot.toolData).slice(0, 9).map(([k, v]) => (
                            <div key={k} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                                <dt className="font-mono text-[10px] font-bold text-slate-500">{k}</dt>
                                <dd className="mt-0.5 truncate font-bold text-slate-900">
                                    {Array.isArray(v) ? `${v.length} items` : typeof v === 'object' && v !== null ? `${Object.keys(v).length} fields` : String(v)}
                                </dd>
                            </div>
                        ))}
                    </dl>
                ) : null}</div> : null}
            </article>
        </section>

        {/* School AI Quotas & Enterprise Governance Matrix */}
        <section data-testid="school-ai-quota-matrix" className="rounded-3xl border bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <div className="flex items-center gap-2 text-indigo-600">
                        <Building2 size={20} />
                        <h2 className="text-lg font-black">إدارة كوتة المدارس وحزم الذكاء الاصطناعي المؤسسية</h2>
                    </div>
                    <p className="mt-1 text-xs font-bold text-gray-500">
                        مراقبة وتوزيع حصص التوكنز وتوليد الاختبارات من PDF والصوت الذكي لمدارس الشراكة الأكاديمية.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700">
                        {schoolQuotas.length} مدارس نشطة
                    </span>
                </div>
            </div>

            {schoolQuotas.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs font-bold text-slate-500">
                    لا توجد مدارس نشطة مسجلة لعرض حصص الذكاء الاصطناعي حاليًا.
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-right text-xs">
                        <thead>
                            <tr className="border-b bg-slate-50/75 text-gray-500 font-black">
                                <th className="p-3">المدرسة والباقة</th>
                                <th className="p-3">استهلاك التوكنز الشهري</th>
                                <th className="p-3">توليد الاختبارات (AI PDF)</th>
                                <th className="p-3">دقائق الصوت التفاعلي</th>
                                <th className="p-3">السبورة الذكية</th>
                                <th className="p-3 text-center">الإجراءات</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y font-bold">
                            {schoolQuotas.map((school) => {
                                const limit = school.tokenLimit > 0 ? school.tokenLimit : 1;
                                const tokenPercent = Math.min(100, Math.round((school.tokensUsed / limit) * 100));
                                return (
                                    <tr key={school.id} className="hover:bg-slate-50/50">
                                        <td className="p-3">
                                            <div className="font-black text-slate-800">{school.name}</div>
                                            <div className="mt-1 flex items-center gap-1.5">
                                                <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-black ${
                                                    school.tier === 'enterprise'
                                                        ? 'bg-purple-100 text-purple-800'
                                                        : school.tier === 'pro'
                                                        ? 'bg-blue-100 text-blue-800'
                                                        : 'bg-slate-100 text-slate-700'
                                                }`}>
                                                    {school.tier === 'enterprise' ? 'مؤسسي Enterprise' : school.tier === 'pro' ? 'متقدم Pro' : 'أساسي Basic'}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="p-3 min-w-[140px]">
                                            <div className="flex justify-between text-[11px] mb-1">
                                                <span>{school.tokensUsed.toLocaleString('en-US')}</span>
                                                <span className="text-gray-400">/ {school.tokenLimit.toLocaleString('en-US')}</span>
                                            </div>
                                            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full ${
                                                        tokenPercent > 85 ? 'bg-rose-500' : tokenPercent > 60 ? 'bg-amber-500' : 'bg-indigo-600'
                                                    }`}
                                                    style={{ width: `${tokenPercent}%` }}
                                                />
                                            </div>
                                        </td>
                                        <td className="p-3">
                                            <div className="flex items-center gap-1.5">
                                                <FileSpreadsheet size={14} className="text-indigo-500" />
                                                <span>{school.pdfExamsUsed}</span>
                                                <span className="text-gray-400">/ {school.pdfExamLimit} اختبار</span>
                                            </div>
                                        </td>
                                        <td className="p-3">
                                            <div className="flex items-center gap-1.5">
                                                <Volume2 size={14} className="text-emerald-600" />
                                                <span>{school.voiceMinutesUsed}</span>
                                                <span className="text-gray-400">/ {school.voiceMinutesLimit} دقيقة</span>
                                            </div>
                                        </td>
                                        <td className="p-3">
                                            {school.whiteboardEnabled ? (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-black text-emerald-700">
                                                    <Sparkles size={12} />
                                                    مفعلة
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-black text-slate-500">
                                                    غير مشمولة
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-3 text-center">
                                            <button
                                                type="button"
                                                disabled={saving === 'quota:' + school.id}
                                                onClick={() => void resetSchoolUsage(school.id)}
                                                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-[11px] font-black text-slate-700 hover:bg-slate-100 disabled:opacity-40 transition cursor-pointer"
                                            >
                                                <RefreshCcw size={12} />
                                                تصفير الاستهلاك
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </section>

        {/* Live Provider Telemetry & Circuit Breaker Pulse */}
        <section data-testid="live-telemetry-gemini" className="rounded-3xl border bg-gradient-to-r from-slate-900 to-indigo-950 p-6 text-white shadow-sm space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <div className="flex items-center gap-2 text-indigo-300">
                        <Timer size={20} />
                        <h2 className="text-lg font-black text-white">مؤشرات الاستجابة اللحظية ومراقبة دوائر الأعطال</h2>
                    </div>
                    <p className="mt-1 text-xs font-bold text-slate-300">
                        مراقبة كمون Gemini الفعلي، حالة الدوائر، وضبط قواطع الدوائر التلقائية (Circuit Breaker).
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        data-testid="btn-ping-gemini"
                        disabled={isPinging}
                        onClick={() => void pingGemini()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                    >
                        {isPinging ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                        فحص استجابة Gemini
                    </button>
                    <button
                        type="button"
                        data-testid="btn-reset-circuit"
                        disabled={saving === 'reset-circuit'}
                        onClick={() => void resetCircuitBreaker()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-black text-white hover:bg-white/20 disabled:opacity-40 transition cursor-pointer"
                    >
                        <ShieldCheck size={14} className="text-emerald-400" />
                        إعادة ضبط الدائرة
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 pt-2">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-400">كمون استجابة Gemini</span>
                        <span className="flex h-2.5 w-2.5 relative">
                            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${geminiLatency !== null ? 'bg-emerald-500' : 'bg-slate-500'}`}></span>
                        </span>
                    </div>
                    <div data-testid="gemini-latency-value" className="mt-2 text-2xl font-black text-emerald-400">
                        {geminiLatency !== null ? `${geminiLatency} ms` : '—'}
                    </div>
                    <div className="text-[11px] text-slate-400 font-bold mt-1">
                        {geminiLatency !== null ? 'قياس فحص مباشر' : 'لم يُجرَ فحص بعد'}
                    </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                    <span className="text-xs font-bold text-slate-400">حالة دائرة الأعطال</span>
                    <div className={`mt-2 text-lg font-black ${telemetry.openCount > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                        {telemetry.openCount > 0 ? `مفتوحة (${telemetry.openCount})` : 'مغلقة ومستقرة'}
                    </div>
                    <div className="text-[11px] text-slate-400 font-bold mt-1">
                        {telemetry.openCount > 0 ? 'Circuit Open' : 'Circuit Closed'}
                    </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                    <span className="text-xs font-bold text-slate-400">معدل نجاح آخر 24 ساعة</span>
                    <div className="mt-2 text-2xl font-black text-indigo-300">{telemetry.availability}</div>
                    <div className="text-[11px] text-slate-400 font-bold mt-1">
                        {telemetry.total24h > 0 ? `${telemetry.total24h} طلب · ${telemetry.errors24h} أخطاء` : 'لا توجد طلبات خلال 24 ساعة'}
                    </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                    <span className="text-xs font-bold text-slate-400">سلسلة الـ Fallback</span>
                    <div className="mt-2 text-base font-black text-slate-200 truncate" title={telemetry.chain}>{telemetry.chain}</div>
                    <div className="text-[11px] text-slate-400 font-bold mt-1">حسب ترتيب الأولوية المفعلة</div>
                </div>
            </div>
        </section>

        <section className="grid gap-4 xl:grid-cols-2">
            {providers.map(row => {
                const circuitOpen = Boolean(row.health.openUntil && new Date(row.health.openUntil).getTime() > Date.now());
                return <article key={row.provider} className="rounded-3xl border bg-white p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-3"><div><div className="text-lg font-black">{labels[row.provider]}</div><div className="mt-1 text-xs font-bold text-gray-500">priority {row.priority} · revision {row.revision}</div></div><div className="flex flex-wrap justify-end gap-2">{row.secretConfigured ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700">Runtime configured</span> : <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-black text-amber-800">بدون مفتاح/Runtime</span>}{circuitOpen ? <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-black text-rose-700">Circuit open</span> : null}</div></div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1"><span className="text-xs font-black">الموديل</span><input aria-label={`موديل ${labels[row.provider]}`} value={row.model} onChange={e => patch(row.provider, 'model', e.target.value)} className="w-full rounded-xl border p-2.5" /></label>
                        <label className="space-y-1"><span className="text-xs font-black">الأولوية</span><input aria-label={`أولوية ${labels[row.provider]}`} type="number" min={1} max={1000} value={row.priority} onChange={e => patch(row.provider, 'priority', Number(e.target.value))} className="w-full rounded-xl border p-2.5" /></label>
                        <label className="space-y-1"><span className="text-xs font-black">حد الإخراج</span><input aria-label={`حد إخراج ${labels[row.provider]}`} type="number" min={64} max={2000} value={row.maxOutputTokens} onChange={e => patch(row.provider, 'maxOutputTokens', Number(e.target.value))} className="w-full rounded-xl border p-2.5" /></label>
                        <label className="flex items-center gap-2 rounded-xl border p-2.5"><input aria-label={`تفعيل ${labels[row.provider]}`} type="checkbox" checked={row.enabled} onChange={e => patch(row.provider, 'enabled', e.target.checked)} /><span className="text-sm font-black">مفعل في fallback chain</span></label>
                    </div>
                    <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs font-bold text-gray-600"><div>Base URL: <span className="font-mono">{row.baseUrl || 'server-local runtime'}</span></div><div className="mt-1">Failures: {row.health.consecutiveFailures}{row.health.lastError ? ` · آخر خطأ: ${row.health.lastError}` : ''}</div></div>
                    <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => void save(row)} disabled={Boolean(saving)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-black text-white disabled:opacity-40">{saving === 'save:' + row.provider ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}حفظ</button><button type="button" onClick={() => void test(row)} disabled={Boolean(saving) || !row.secretConfigured} className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-black disabled:opacity-40">{saving === 'test:' + row.provider ? <Loader2 size={15} className="animate-spin" /> : <FlaskConical size={15} />}اختبار المزود</button></div>
                    {cloudProviders.has(row.provider) ? (
                        <AiProviderCredentialsPanel key={user.id + row.provider} actorId={user.id} provider={row.provider} providerLabel={labels[row.provider]} getCsrfToken={getCsrfToken} onChanged={() => void refreshProvidersQuietly()} />
                    ) : null}
                </article>
            })}
        </section>

        <section className="overflow-hidden rounded-3xl border bg-white shadow-sm"><div className="flex items-center gap-2 border-b p-4"><Activity size={18} className="text-indigo-600" /><h2 className="font-black">سجل التفاعلات</h2></div>{interactions.length === 0 ? <div className="p-8 text-center text-sm font-bold text-gray-500">لا توجد تفاعلات مسجلة.</div> : <div className="divide-y">{interactions.map(row => <article key={row.id} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center"><div><div className="font-black">{row.capability || row.endpoint}</div><div className="mt-1 text-xs font-bold text-gray-500">{row.provider} · {row.model || '—'} · {row.latencyMs}ms · tokens {row.totalTokens}</div>{row.errorCategory ? <div className="mt-1 text-xs font-bold text-rose-700">{row.errorCategory}</div> : null}</div><div className="flex items-center gap-2">{row.status === 'success' ? <CheckCircle2 size={16} className="text-emerald-600" /> : <ShieldAlert size={16} className={row.status === 'fallback' ? 'text-amber-600' : 'text-rose-600'} />}<span className="rounded-xl border px-3 py-2 text-xs font-black">{row.status}{row.cacheHit ? ' · cache' : ''}</span></div></article>)}</div>}</section>
    </main>;
}
