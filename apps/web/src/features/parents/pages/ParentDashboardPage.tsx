import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, BookOpen, CalendarDays, Check, CheckCircle2,
  ChevronLeft, Clock3, Copy, Download, FileText, Loader2,
  MessageCircle, Printer, RefreshCcw, Send, ShieldCheck,
  Sparkles, Target, UserPlus, Users, X, XCircle, Zap
} from 'lucide-react';
import { useAuth } from '../../auth/state/AuthProvider';
import { notificationClient } from '../../notifications/api/notification-client';
import type { NotificationPreferences } from '../../notifications/api/notification-types';
import { parentsClient } from '../api/parents-client';
import { MonthlySessionRecordPanel } from '../../classroom/components/MonthlySessionRecordPanel';
import type {
  ParentChildSummary,
  ParentDashboard,
  ParentPaymentApproval,
  ParentResultPage,
  ParentWeeklyReport,
  RecentlyUnlinkedStudent,
} from '../api/parents-types';

type Tab = 'overview' | 'results' | 'skills' | 'report' | 'link' | 'approvals';

function scoreTone(score: number) {
  if (score >= 80) return 'bg-emerald-50 text-emerald-700 border-emerald-100';
  if (score >= 60) return 'bg-amber-50 text-amber-800 border-amber-100';
  return 'bg-rose-50 text-rose-700 border-rose-100';
}
function score(score: number) { return `${Math.round(score)}%`; }
function date(value: string) { return new Date(value).toLocaleDateString('ar-SA', { year: 'numeric', month: 'short', day: 'numeric' }); }

export function ParentDashboardPage() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [data, setData] = useState<ParentDashboard | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [selectedId, setSelectedId] = useState('');
  const [results, setResults] = useState<ParentResultPage | null>(null);
  const [resultsStudentId, setResultsStudentId] = useState('');
  const [weekly, setWeekly] = useState<ParentWeeklyReport | null>(null);
  const [busy, setBusy] = useState(true);
  const [detailBusy, setDetailBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedCoach, setCopiedCoach] = useState(false);
  const [reload, setReload] = useState(0);

  // WhatsApp & Digest Settings (persisted via /api/v1/notifications/me/preferences)
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [prefLoading, setPrefLoading] = useState(true);
  const [prefSaving, setPrefSaving] = useState(false);
  const [prefError, setPrefError] = useState('');
  const [requestReportLoading, setRequestReportLoading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [feedbackPartial, setFeedbackPartial] = useState(false);

  // Parent Approvals State (populated from GET /api/v1/parents/approvals)
  const [approvals, setApprovals] = useState<ParentPaymentApproval[]>([]);
  const [approvalsLoading, setApprovalsLoading] = useState(false);
  const [approvalsError, setApprovalsError] = useState('');
  const [approvalBusyId, setApprovalBusyId] = useState('');
  const [unlinkBusyId, setUnlinkBusyId] = useState('');
  const [linkError, setLinkError] = useState('');
  const [unlinkTarget, setUnlinkTarget] = useState<{ studentId: string; name: string } | null>(null);
  const [unlinkConfirmName, setUnlinkConfirmName] = useState('');
  const [recentlyUnlinked, setRecentlyUnlinked] = useState<RecentlyUnlinkedStudent[]>([]);

  useEffect(() => {
    if (authLoading || !user || !user.roles.includes('parent')) return;
    const controller = new AbortController();
    setBusy(true);
    setError('');
    setData(null);
    setResults(null);
    setResultsStudentId('');
    setWeekly(null);
    parentsClient.recentlyUnlinked(controller.signal)
      .then((row) => { if (!controller.signal.aborted) setRecentlyUnlinked(row.items); })
      .catch(() => { if (!controller.signal.aborted) setRecentlyUnlinked([]); });
    parentsClient.dashboard(1, 20, controller.signal)
      .then((row) => {
        if (!controller.signal.aborted) {
          setData(row);
          setSelectedId((current) => row.children.some((x) => x.studentId === current) ? current : (row.children[0]?.studentId || ''));
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setData(null);
          setError(e instanceof Error ? e.message : 'تعذر تحميل متابعة الأبناء');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [authLoading, reload, user]);

  useEffect(() => {
    if (authLoading || !user || !user.roles.includes('parent')) return;
    const controller = new AbortController();
    setPrefLoading(true);
    setPrefError('');
    notificationClient.preferences(controller.signal)
      .then((out) => {
        if (!controller.signal.aborted) {
          setPreferences(out.preferences);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setPreferences(null);
          setPrefError(e instanceof Error ? e.message : 'تعذر تحميل تفضيل ملخصات واتساب');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPrefLoading(false);
      });
    return () => controller.abort();
  }, [authLoading, reload, user]);

  useEffect(() => {
    if (tab !== 'results' || !selectedId || !data?.children.some((child) => child.studentId === selectedId)) {
      setResults(null);
      setResultsStudentId('');
      return;
    }
    const controller = new AbortController();
    setDetailBusy(true);
    setError('');
    setResults(null);
    setResultsStudentId('');
    parentsClient.results(selectedId, 1, 20, controller.signal)
      .then((row) => {
        if (!controller.signal.aborted) {
          setResults(row);
          setResultsStudentId(selectedId);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل النتائج');
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailBusy(false);
      });
    return () => controller.abort();
  }, [data, selectedId, tab]);

  useEffect(() => {
    if (tab !== 'report' || !data) {
      setWeekly(null);
      return;
    }
    const controller = new AbortController();
    setDetailBusy(true);
    setError('');
    setWeekly(null);
    parentsClient.weeklyReport(1, 20, controller.signal)
      .then((row) => {
        if (!controller.signal.aborted) setWeekly(row);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل التقرير الأسبوعي');
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailBusy(false);
      });
    return () => controller.abort();
  }, [tab, data]);

  useEffect(() => {
    if (tab !== 'approvals' || !data) return;
    const controller = new AbortController();
    setApprovalsLoading(true);
    setApprovalsError('');
    parentsClient.approvals(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setApprovals(res.items || []);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setApprovals([]);
          setApprovalsError(e instanceof Error ? e.message : 'تعذر تحميل طلبات الموافقات الأبوية');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setApprovalsLoading(false);
      });
    return () => controller.abort();
  }, [tab, data, reload]);

  const selected = useMemo(() => data?.children.find((x) => x.studentId === selectedId) || data?.children[0] || null, [data, selectedId]);
  const priority = useMemo(() => data?.children.flatMap((child) => child.weakSkills.map((skill) => ({ child, skill }))).sort((a, b) => a.skill.mastery - b.skill.mastery).slice(0, 3) || [], [data]);

  const coachRecommendation = useMemo(() => {
    if (!selected) return 'استمر في التحفيز الهادئ ومتابعة حل الاختبارات الدورية بانتظام.';
    if (selected.weakSkills.length > 0) {
      return `نوصي بالتركيز هذا الأسبوع على مهارة (${selected.weakSkills[0].skillName}) وحل 5 أسئلة يومياً لرفع نسبة الإتقان عن 75%.`;
    }
    return 'مستوى الطالب متقدم وثابت؛ نوصي باستمرار التدريب على المحاكيات الكاملة لضبط إدارة الوقت.';
  }, [selected]);

  const weeklySummaryText = useMemo(() => {
    if (!weekly) return '';
    return [
      'ملخص متابعة ولي الأمر - منصة المئة',
      `الفترة: ${date(weekly.periodStart)} — ${date(weekly.periodEnd)}`,
      ...weekly.children.flatMap((row) => [
        `${row.name}: ${row.assessmentCount} اختبار · متوسط ${score(row.averageScore)} · ${row.studyMinutes} دقيقة تقييم`,
        row.weakSkills.length ? `أولوية المهارات: ${row.weakSkills.slice(0, 3).map((skill) => `${skill.skillName} ${score(skill.mastery)}`).join('، ')}` : 'لا توجد مهارات ضعيفة مسجلة حاليًا.',
        `الخطوة التالية: ${row.nextAction || 'استمرار المتابعة الهادئة وإعادة القياس عند توفر دليل جديد.'}`,
      ]),
    ].join('\n');
  }, [weekly]);

  async function copyWeeklySummary() {
    if (!weeklySummaryText) return;
    try {
      await navigator.clipboard.writeText(weeklySummaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('تعذر نسخ الملخص على هذا المتصفح.');
    }
  }

  async function copyCoachRecommendation() {
    try {
      await navigator.clipboard.writeText(coachRecommendation);
      setCopiedCoach(true);
      setTimeout(() => setCopiedCoach(false), 2000);
    } catch {}
  }

  const handleToggleWhatsappDigest = async () => {
    if (!preferences || prefSaving) return;
    setPrefSaving(true);
    setPrefError('');
    try {
      const csrf = await getCsrfToken();
      const out = await notificationClient.updatePreferences(
        {
          parentWhatsAppDigestEnabled: !preferences.parentWhatsAppDigestEnabled,
          expectedRevision: preferences.revision,
        },
        csrf,
      );
      setPreferences(out.preferences);
      setFeedbackPartial(false);
      setFeedback(
        out.preferences.parentWhatsAppDigestEnabled
          ? '✅ تم حفظ تفعيل ملخصات واتساب الأسبوعية (يتطلب رقم هاتف ومزود واتساب مهيأ).'
          : 'تم حفظ إيقاف ملخصات واتساب الأسبوعية.',
      );
      setTimeout(() => setFeedback(''), 3500);
    } catch (e) {
      setPrefError(e instanceof Error ? e.message : 'تعذر حفظ تفضيل ملخصات واتساب');
    } finally {
      setPrefSaving(false);
    }
  };

  const handleRequestWeeklyReport = async () => {
    setRequestReportLoading(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const sent = await parentsClient.sendWeeklyReport(csrf);
      const rep = await parentsClient.weeklyReport(1, 20);
      setWeekly(rep);
      setTab('report');
      setFeedbackPartial(false);
      setFeedback(sent.message || '✅ تم إرسال التقرير الأسبوعي إلى صندوق الإشعارات بنجاح.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إرسال التقرير الأسبوعي حالياً.');
    } finally {
      setRequestReportLoading(false);
      setTimeout(() => setFeedback(''), 4500);
    }
  };

  const handleApprovalDecision = async (item: ParentPaymentApproval, decision: 'approved' | 'rejected') => {
    if (approvalBusyId) return;
    setApprovalBusyId(item.id);
    setApprovalsError('');
    try {
      const csrf = await getCsrfToken();
      const res = await parentsClient.decideApproval(item.id, decision, item.revision, csrf);
      setApprovals((prev) => prev.filter((row) => row.id !== item.id));
      setFeedbackPartial(false);
      setFeedback(res.message || (decision === 'approved' ? 'تم اعتماد الطلب بنجاح.' : 'تم رفض الطلب بنجاح.'));
      setTimeout(() => setFeedback(''), 3500);
    } catch (e) {
      setApprovalsError(e instanceof Error ? e.message : 'تعذر تحديث حالة طلب الموافقة');
    } finally {
      setApprovalBusyId('');
    }
  };

  const handleUnlinkStudent = async () => {
    if (!unlinkTarget || unlinkBusyId) return;
    if (unlinkConfirmName.trim() !== unlinkTarget.name.trim()) {
      setLinkError('اكتب اسم الابن كما هو ظاهر للتأكيد قبل إلغاء الربط.');
      return;
    }
    setUnlinkBusyId(unlinkTarget.studentId);
    setLinkError('');
    try {
      const csrf = await getCsrfToken();
      const res = await parentsClient.unlinkStudent(unlinkTarget.studentId, unlinkConfirmName.trim(), csrf);
      setFeedbackPartial(false);
      setFeedback(res.message || 'تم إلغاء ربط الطالب. يمكنك التراجع خلال 7 أيام.');
      setUnlinkTarget(null);
      setUnlinkConfirmName('');
      setReload((x) => x + 1);
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : 'تعذر إلغاء ربط الطالب');
    } finally {
      setUnlinkBusyId('');
    }
  };

  const handleUndoUnlink = async (studentId: string) => {
    if (unlinkBusyId) return;
    setUnlinkBusyId(studentId);
    setLinkError('');
    try {
      const csrf = await getCsrfToken();
      const res = await parentsClient.undoUnlinkStudent(studentId, csrf);
      if (res.partialRestore) {
        // Explicit partial outcome with counts; the server never names
        // which school withheld a link.
        setFeedbackPartial(true);
        setFeedback(`تمت استعادة ربط الطالب جزئيًا: عدد الروابط المستعادة ${res.restoredLinks ?? 0}، وعدد الروابط التي تعذّرت استعادتها ${res.blockedLinks ?? 0} لأن بعض روابط المدارس لم تعد متاحة للاستعادة حاليًا. تواصل مع إدارة المدرسة إن احتجت إعادة ربطها.`);
      } else {
        setFeedbackPartial(false);
        setFeedback(res.message || 'تمت استعادة ربط الطالب كما كان.');
      }
      setReload((x) => x + 1);
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : 'تعذر التراجع عن إلغاء الربط');
    } finally {
      setUnlinkBusyId('');
    }
  };


  if (authLoading) return <main dir="rtl" className="p-10 text-center font-black"><Loader2 className="mx-auto mb-2 animate-spin" />جاري تحميل لوحة ولي الأمر...</main>;
  if (!user || !user.roles.includes('parent')) return <main dir="rtl" className="p-10 text-center font-black text-rose-700">هذه الصفحة مخصصة لولي الأمر.</main>;
  if (busy) return <main dir="rtl" className="p-10 text-center font-black"><Loader2 className="mx-auto mb-2 animate-spin" />جاري تحميل لوحة ولي الأمر...</main>;

  return (
    <main dir="rtl" data-testid="parent-workspace" className="min-h-[calc(100vh-5rem)] bg-slate-50/60 px-3 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header Hero Banner */}
        <header className="rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-slate-900 p-6 text-white shadow-xl">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-0.5 text-xs font-black text-emerald-100">
                <Sparkles size={12} className="text-amber-300" />
                <span>لوحة ولي الأمر المعتمدة</span>
              </div>
              <h1 className="text-2xl font-black md:text-3xl">متابعة الأبناء ببساطة</h1>
              <p className="mt-2 max-w-2xl text-xs sm:text-sm leading-6 text-emerald-50 font-medium">
                درجة، مهارة تحتاج متابعة، وخطوة واحدة واضحة.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label="التقرير"
                onClick={() => setTab('report')}
                className="rounded-2xl bg-white px-4 py-2.5 text-xs font-black text-emerald-800 hover:bg-emerald-50 shadow-sm transition-all"
              >
                التقرير
              </button>
              <button
                type="button"
                aria-label="تحديث لوحة ولي الأمر"
                onClick={() => setReload((x) => x + 1)}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-white/10 border border-white/20 px-4 py-2.5 text-xs font-black hover:bg-white/20 transition-all"
              >
                <RefreshCcw size={14} /> تحديث
              </button>
            </div>
          </div>
        </header>

        {/* Global Feedback Banner */}
        {feedback && (
          <div role={feedbackPartial ? 'alert' : undefined} className={`rounded-2xl border p-4 text-xs font-black animate-fade-in flex items-center justify-between ${feedbackPartial ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
            <span>{feedback}</span>
            <button type="button" onClick={() => { setFeedback(''); setFeedbackPartial(false); }} className="text-emerald-600 hover:text-emerald-800">
              <X size={16} />
            </button>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-50 p-4 font-bold text-rose-700">
            <span>{error}</span>
            <button type="button" onClick={() => setReload((x) => x + 1)} className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs hover:bg-rose-100">
              إعادة المحاولة
            </button>
          </div>
        )}

        {/* Navigation Tabs (The 6 Canonical Parent Tabs) */}
        <nav aria-label="أقسام لوحة ولي الأمر" className="grid grid-cols-2 gap-2 rounded-3xl border border-slate-100 bg-white p-2 shadow-xs sm:grid-cols-6">
          {[
            ['overview', 'متابعة الأبناء', Users],
            ['results', 'نتائج الأبناء', FileText],
            ['skills', 'المهارات الضعيفة', Target],
            ['report', 'تقرير الأسبوع', CalendarDays],
            ['link', 'ربط ابن جديد', UserPlus],
            ['approvals', `الموافقات (${approvals.filter((a) => a.status === 'pending').length})`, ShieldCheck],
          ].map(([id, label, Icon]: any) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-2xl px-3 py-2.5 text-xs font-black transition-all ${
                tab === id ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20' : 'text-slate-600 hover:bg-slate-50 hover:text-emerald-700'
              }`}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {!data ? (
          <section className="rounded-3xl border bg-white p-10 text-center shadow-sm">
            <h2 className="text-xl font-black text-rose-700">تعذر تحميل بيانات الأبناء</h2>
            <p className="mt-2 text-sm text-gray-500">يمكن إعادة المحاولة دون عرض بيانات قديمة.</p>
          </section>
        ) : data.children.length === 0 ? (
          <section className="rounded-3xl border bg-white p-10 text-center shadow-sm">
            <Users className="mx-auto text-gray-300" size={44} />
            <h2 className="mt-3 text-xl font-black text-gray-900">لا يوجد أبناء مرتبطون بالحساب</h2>
            <p className="mt-2 text-sm leading-7 text-gray-500">
              لا تعرض هذه الصفحة أي طالب خارج العلاقات المعتمدة. يتم توثيق وربط الأبناء مركزياً عبر إدارة المدرسة ونظام نور لضمان سرية وحماية السجلات الأكاديمية. يمكنك مراجعة تبويب <b>«ربط ابن جديد»</b> للاطلاع على إجراءات التوثيق النظامية.
            </p>
            {recentlyUnlinked.length > 0 ? (
              <div className="mx-auto mt-6 max-w-md space-y-3 text-right">
                <h3 className="text-xs font-black text-amber-900">أبناء أُلغي ربطهم مؤخرًا ويمكن التراجع خلال 7 أيام:</h3>
                {recentlyUnlinked.map((child) => (
                  <div key={child.studentId} className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <div>
                      <div className="text-xs font-black text-slate-900">{child.name}</div>
                      <div className="text-[11px] font-bold text-slate-500">يمكن التراجع حتى {date(child.undoUntil)}</div>
                    </div>
                    <button
                      type="button"
                      disabled={unlinkBusyId === child.studentId}
                      onClick={() => void handleUndoUnlink(child.studentId)}
                      className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      {unlinkBusyId === child.studentId ? 'جاري الاستعادة...' : 'التراجع واستعادة الربط'}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ) : (
          <>
            {/* KPI Stat Cards */}
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="text-xs font-bold text-slate-500">الأبناء المرتبطون</div>
                <div className="mt-2 text-2xl font-black text-slate-900">{data.summary.totalChildren} طالب</div>
                <div className="mt-1 text-[11px] font-bold text-emerald-600">علاقة نشطة وموثقة ✓</div>
              </div>
              <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="text-xs font-bold text-slate-500">اختبارات 7 أيام</div>
                <div className="mt-2 text-2xl font-black text-indigo-700">{data.summary.weeklyAssessmentCount} اختبار</div>
                <div className="mt-1 text-[11px] font-bold text-slate-400">محاولات مكتملة</div>
              </div>
              <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="text-xs font-bold text-slate-500">متوسط الأسبوع العام</div>
                <div className="mt-2 text-2xl font-black text-emerald-700">{score(data.summary.weeklyAverageScore)}</div>
                <div className="mt-1 text-[11px] font-bold text-emerald-600">مستوى إتقان جيد</div>
              </div>
              <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="text-xs font-bold text-slate-500">مهارات تحتاج متابعة</div>
                <div className="mt-2 text-2xl font-black text-amber-700">{data.summary.weakSkills} مهارة</div>
                <div className="mt-1 text-[11px] font-bold text-amber-600">تحت الملاحظة</div>
              </div>
            </section>

            {/* TAB 1: OVERVIEW */}
            {tab === 'overview' && (
              <div className="space-y-6 animate-fade-in">
                {/* Quick Parent Tools: WhatsApp Weekly Digest & Request Report */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* WhatsApp Weekly Digest Card */}
                  <div className="rounded-3xl border border-emerald-100 bg-emerald-50/50 p-5 shadow-xs flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white font-black shadow-sm shrink-0">
                          <MessageCircle size={22} />
                        </div>
                        <div>
                          <h4 className="font-black text-slate-900 text-sm">ملخصات واتساب الأسبوعية</h4>
                          <p className="text-xs text-slate-500 font-bold mt-0.5">
                            {prefLoading
                              ? 'جاري تحميل تفضيل الإشعارات...'
                              : preferences
                                ? 'تلقي تقرير فوري بنتائج واختبارات الأبناء أسبوعياً عبر واتساب (يتطلب رقم هاتف ومزود مهيأ).'
                                : 'تعذر تحميل تفضيل ملخصات واتساب من الخادم.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(preferences?.parentWhatsAppDigestEnabled)}
                        aria-label="ملخصات واتساب الأسبوعية"
                        disabled={prefLoading || prefSaving || !preferences}
                        onClick={() => void handleToggleWhatsappDigest()}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2 ${
                          preferences?.parentWhatsAppDigestEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                        } ${prefLoading || prefSaving || !preferences ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                            preferences?.parentWhatsAppDigestEnabled ? 'translate-x-0' : '-translate-x-5'
                          }`}
                        />
                      </button>
                    </div>
                    {prefError ? (
                      <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                        {prefError}
                      </div>
                    ) : null}
                  </div>

                  {/* Immediate Report Request Card */}
                  <div className="rounded-3xl border border-indigo-100 bg-indigo-50/50 p-5 shadow-xs flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white font-black shadow-sm shrink-0">
                        <FileText size={22} />
                      </div>
                      <div>
                        <h4 className="font-black text-slate-900 text-sm">طلب التقرير الشامل الفوري</h4>
                        <p className="text-xs text-slate-500 font-bold mt-0.5">
                          توليد ملف التقرير الأكاديمي المعتمد لجميع الأبناء الآن.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestWeeklyReport}
                      disabled={requestReportLoading}
                      className="rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-black text-white shrink-0 shadow-sm active:scale-95 transition-all"
                    >
                      {requestReportLoading ? <Loader2 size={14} className="animate-spin inline ml-1" /> : <Send size={14} className="inline ml-1" />}
                      <span>طلب التقرير</span>
                    </button>
                  </div>
                </div>

                {/* Linked Children Cards */}
                <section className="space-y-3">
                  <h2 className="text-base font-black text-slate-900">الأبناء المسجلون في المنصة</h2>
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {data.children.map((child) => (
                      <ChildCard
                        key={child.studentId}
                        child={child}
                        onResults={() => {
                          setSelectedId(child.studentId);
                          setTab('results');
                        }}
                        onSkills={() => {
                          setSelectedId(child.studentId);
                          setTab('skills');
                        }}
                      />
                    ))}
                  </div>
                </section>

                {/* Coach Recommended Message Card */}
                <section className="rounded-3xl border border-amber-200 bg-amber-50/60 p-5 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500 text-white font-bold shrink-0">
                        <Zap size={20} />
                      </span>
                      <div>
                        <h3 className="text-sm font-black text-slate-900">رسالة الموجه والمدرب الموصى بها للابن</h3>
                        <p className="text-xs text-slate-500 mt-0.5">خطوة توجيهية محددة يمكنك مشاركتها مع ابنك اليوم لدعمه وتشجيعه.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={copyCoachRecommendation}
                      className="flex items-center gap-1.5 self-start sm:self-center rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-black text-amber-900 hover:bg-amber-100/60 transition-all shadow-xs"
                    >
                      <Copy size={13} />
                      <span>{copiedCoach ? 'تم النسخ بنجاح!' : 'نسخ الرسالة للابن'}</span>
                    </button>
                  </div>

                  <div className="mt-4 rounded-2xl bg-white p-4 border border-amber-100 text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                    « {coachRecommendation} »
                  </div>
                </section>

                {/* Follow-up Plan */}
                <section data-testid="parent-follow-up-plan" className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs">
                  <div className="flex items-start gap-2 border-b border-slate-100 pb-4">
                    <Target size={20} className="mt-0.5 text-amber-600" />
                    <div>
                      <h2 className="text-base font-black text-slate-900">خطة متابعة ولي الأمر والتدخلات المعتمدة</h2>
                      <p className="mt-1 text-xs font-bold leading-6 text-slate-500">
                        ترتيب هادئ مبني على الأدلة التعليمية الرسمية لتوجيه الطالب نحو المهارات الحرجة.
                      </p>
                    </div>
                  </div>

                  {priority.length ? (
                    <div className="mt-5 grid gap-3 md:grid-cols-3">
                      {priority.map(({ child, skill }, index) => (
                        <div key={child.studentId + skill.skillId} className="rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-black text-amber-900">{child.name}</div>
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-black text-amber-800 border border-amber-200">
                              الخطوة {index + 1}
                            </span>
                          </div>
                          <div className="mt-2 font-black text-slate-900 text-sm">{skill.skillName}</div>
                          <div className="mt-2 text-2xl font-black text-amber-800">{score(skill.mastery)}</div>
                          <p className="mt-2 text-xs font-bold leading-6 text-slate-600">{skill.recommendedAction}</p>
                          <div className="mt-3 pt-2 border-t border-amber-200/50 text-[10px] font-black text-amber-800">
                            الدليل الحالي: {skill.evidenceCount} محاولة · آخر قياس: {date(skill.lastEvidenceAt)}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-5 rounded-2xl bg-emerald-50 p-5 text-xs sm:text-sm font-bold text-emerald-700">
                      لا توجد مهارات أقل من حد الإتقان المطلوب حالياً. استمر في المتابعة الإيجابية والتحفيز!
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 2: RESULTS */}
            {tab === 'results' && (
              <section className="rounded-3xl border border-slate-100 bg-white shadow-xs animate-fade-in">
                <div className="border-b border-slate-100 p-5 sm:p-6">
                  <h2 className="text-xl font-black text-slate-900">سجل نتائج الاختبارات المعتمدة</h2>
                  <p className="mt-1 text-xs text-slate-500 font-bold">ملخص النتيجة فقط؛ لا تعرض لوحة ولي الأمر إجابات الطالب أو مفاتيح الإجابة.</p>
                  <ChildSelector children={data.children} selectedId={selectedId} onSelect={setSelectedId} />
                </div>

                {detailBusy ? (
                  <Loading />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {resultsStudentId === selectedId && results?.items.length ? (
                      results.items.map((row) => (
                        <article key={row.attemptId} className="grid gap-3 p-5 sm:grid-cols-[1fr_auto] sm:items-center hover:bg-slate-50/50 transition-colors">
                          <div>
                            <div className="font-black text-slate-900 text-sm">{row.title}</div>
                            <div className="mt-1 text-xs font-bold text-slate-500">
                              المحاولة #{row.attemptNumber} · تاريخ الإتمام: {date(row.finalizedAt)} · استغرق: {Math.round(row.timeSpentSeconds / 60)} دقيقة
                            </div>
                            <div className="mt-2 text-xs font-bold text-slate-500 flex items-center gap-3">
                              <span className="text-emerald-700">صحيح: {row.correctAnswers} ✓</span>
                              <span className="text-rose-700">خطأ: {row.wrongAnswers} ✗</span>
                              <span className="text-slate-400">دون إجابة: {row.unanswered}</span>
                            </div>
                          </div>
                          <div className={`rounded-2xl border px-4 py-3 text-2xl font-black text-center ${scoreTone(row.score)}`}>
                            {score(row.score)}
                          </div>
                        </article>
                      ))
                    ) : (
                      <div className="p-10 text-center text-xs font-bold text-slate-400">
                        لا توجد اختبارات مسجلة لهذا الطالب في الفترة الحالية.
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* TAB 3: SKILLS */}
            {tab === 'skills' && (
              <section className="rounded-3xl border border-slate-100 bg-white p-5 sm:p-6 shadow-xs animate-fade-in">
                <div>
                  <h2 className="text-xl font-black text-slate-900">المهارات التي تحتاج متابعة</h2>
                  <p className="mt-1 text-xs text-slate-500 font-bold">مبنية على أداء الطالب في محرك التعلّم وتوضح الخطوة العلاجية الموصى بها.</p>
                  <ChildSelector children={data.children} selectedId={selectedId} onSelect={setSelectedId} />
                </div>

                {selected?.weakSkills.length ? (
                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    {selected.weakSkills.map((item) => (
                      <article key={item.skillId} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="font-black text-slate-900 text-sm">{item.skillName}</div>
                            <div className="mt-1 text-xs font-bold text-slate-400">{item.status} · {item.evidenceCount} أدلة قياس</div>
                          </div>
                          <span className={`rounded-xl border px-3 py-1.5 text-base font-black ${scoreTone(item.mastery)}`}>
                            {score(item.mastery)}
                          </span>
                        </div>
                        <div className="mt-3 rounded-xl bg-white p-3 text-xs font-bold leading-6 text-indigo-900 border border-slate-100">
                          <b className="block text-indigo-950 font-black mb-0.5">التوصية العلاجية:</b>
                          {item.recommendedAction}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="mt-5 rounded-2xl bg-emerald-50 p-6 text-xs sm:text-sm font-bold text-emerald-800">
                    جميع المهارات فوق 75% لهذا الطالب. مستوى الإتقان ممتاز!
                  </div>
                )}
              </section>
            )}

            {/* TAB 4: WEEKLY REPORT */}
            {tab === 'report' && selected && (
              <div className="mb-5"><MonthlySessionRecordPanel studentId={selected.studentId} studentName={selected.name} /></div>
            )}
            {tab === 'report' && (
              <section className="rounded-3xl border border-slate-100 bg-white p-5 sm:p-6 shadow-xs animate-fade-in">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-start gap-3">
                    <CalendarDays className="mt-1 text-emerald-600" size={22} />
                    <div>
                      <h2 className="text-xl font-black text-slate-900">التقرير الأسبوعي المبسط</h2>
                      <p className="mt-1 text-xs text-slate-500 font-bold">نافذة آخر 7 أيام من البيانات الموثقة. هذه المرحلة تعرض التقرير فقط؛ إرسال البريد/واتساب يتبع Communication ولا يتم تنفيذه من Parents.</p>
                    </div>
                  </div>

                  {weekly && (
                    <div className="flex items-center gap-2">
                      <div data-testid="weekly-report-period" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-800 border border-emerald-100">
                        {date(weekly.periodStart)} — {date(weekly.periodEnd)}
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyWeeklySummary()}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-50"
                      >
                        {copied ? 'تم نسخ الملخص' : 'نسخ ملخص الأسبوع'}
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white hover:bg-slate-800"
                      >
                        طباعة
                      </button>
                    </div>
                  )}
                </div>

                {detailBusy ? (
                  <Loading />
                ) : (
                  <div className="mt-5 space-y-4">
                    {weekly?.children.length ? (
                      weekly.children.map((row) => (
                        <article key={row.studentId} className="rounded-2xl border border-slate-100 bg-slate-50/50 p-5">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="font-black text-slate-900 text-base">{row.name}</div>
                              <div className="mt-1 text-xs font-bold text-slate-500">
                                {row.assessmentCount} اختبار منجز · {row.studyMinutes} دقيقة تقييم خلال الأسبوع
                              </div>
                            </div>
                            <div className={`rounded-xl border px-3 py-1.5 text-xl font-black ${scoreTone(row.averageScore)}`}>
                              {score(row.averageScore)}
                            </div>
                          </div>

                          {row.weakSkills.length ? (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {row.weakSkills.map((skill) => (
                                <span key={skill.skillId} className="rounded-full bg-amber-50 px-3 py-1 text-xs font-black text-amber-800 border border-amber-200">
                                  {skill.skillName} ({score(skill.mastery)})
                                </span>
                              ))}
                            </div>
                          ) : null}

                          <div className="mt-3 rounded-xl bg-white p-3 text-xs font-bold text-indigo-900 border border-slate-100">
                            {row.nextAction || 'استمرار المتابعة الهادئة والإيجابية.'}
                          </div>
                        </article>
                      ))
                    ) : (
                      <div className="p-10 text-center text-xs font-bold text-slate-400">
                        لا توجد بيانات أسبوعية مسجلة للأبناء المرتبطين.
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* TAB 5: LINK CHILD */}
            {tab === 'link' && (
              <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs max-w-2xl mx-auto animate-fade-in">
                <div className="text-center mb-6">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 mx-auto font-black mb-3">
                    <UserPlus size={24} />
                  </span>
                  <h2 className="text-xl font-black text-slate-900">إجراءات توثيق وربط الأبناء</h2>
                  <p className="mt-1 text-xs text-slate-500 font-bold max-w-md mx-auto leading-relaxed">
                    يتم ربط حساب ولي الأمر بالطلاب مركزياً عبر إدارة المدرسة وسجلات نظام نور لحماية خصوصية بيانات الطلاب وضمان صحة السجلات الأكاديمية.
                  </p>
                </div>

                <div className="space-y-4">
                  {linkError ? (
                    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                      {linkError}
                    </div>
                  ) : null}

                  <div className="rounded-2xl bg-slate-50 p-5 border border-slate-200/80 space-y-3">
                    <h3 className="text-xs font-black text-slate-900">الأبناء المرتبطون حالياً ({data.children.length}):</h3>
                    <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200 bg-white">
                      {data.children.map((child) => (
                        <div key={child.studentId} className="flex items-center justify-between gap-3 p-3">
                          <div>
                            <div className="text-xs font-black text-slate-900">{child.name}</div>
                            <div className="text-[11px] font-bold text-slate-500">علاقة موثقة</div>
                          </div>
                          <button
                            type="button"
                            disabled={unlinkBusyId === child.studentId}
                            onClick={() => { setUnlinkTarget({ studentId: child.studentId, name: child.name }); setUnlinkConfirmName(''); setLinkError(''); }}
                            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            {unlinkBusyId === child.studentId ? 'جاري الإلغاء...' : 'إلغاء الربط'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {unlinkTarget ? (
                    <div role="alertdialog" aria-label="تأكيد إلغاء الربط" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 space-y-3">
                      <h3 className="text-xs font-black text-rose-800">تأكيد إلغاء ربط {unlinkTarget.name}</h3>
                      <p className="text-xs font-bold text-rose-700 leading-relaxed">
                        لن يتم إلغاء الربط إلا بعد كتابة اسم الابن كما هو ظاهر: <strong>{unlinkTarget.name}</strong>.
                        وبعد الإلغاء يمكنك التراجع واستعادة الربط كما كان خلال 7 أيام.
                      </p>
                      <input
                        value={unlinkConfirmName}
                        onChange={(e) => setUnlinkConfirmName(e.target.value)}
                        placeholder="اكتب اسم الابن للتأكيد"
                        aria-label="اسم الابن للتأكيد"
                        className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={unlinkBusyId === unlinkTarget.studentId || unlinkConfirmName.trim() !== unlinkTarget.name.trim()}
                          onClick={() => void handleUnlinkStudent()}
                          className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          {unlinkBusyId === unlinkTarget.studentId ? 'جاري الإلغاء...' : 'تأكيد إلغاء الربط'}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setUnlinkTarget(null); setUnlinkConfirmName(''); }}
                          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-black text-slate-700"
                        >
                          تراجع عن الإجراء
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {recentlyUnlinked.length > 0 ? (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3">
                      <h3 className="text-xs font-black text-amber-900">أبناء أُلغي ربطهم مؤخرًا ويمكن التراجع:</h3>
                      <div className="divide-y divide-amber-200/70 rounded-xl border border-amber-200 bg-white">
                        {recentlyUnlinked.map((child) => (
                          <div key={child.studentId} className="flex items-center justify-between gap-3 p-3">
                            <div>
                              <div className="text-xs font-black text-slate-900">{child.name}</div>
                              <div className="text-[11px] font-bold text-slate-500">يمكن التراجع حتى {date(child.undoUntil)}</div>
                            </div>
                            <button
                              type="button"
                              disabled={unlinkBusyId === child.studentId}
                              onClick={() => void handleUndoUnlink(child.studentId)}
                              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              {unlinkBusyId === child.studentId ? 'جاري الاستعادة...' : 'التراجع واستعادة الربط'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="rounded-2xl bg-slate-50 p-5 border border-slate-200/80 space-y-3">
                    <h3 className="text-xs font-black text-slate-900">خطوات إضافة ابن غير ظاهر في حسابك:</h3>
                    <ol className="list-decimal list-inside space-y-2 text-xs font-medium text-slate-700 leading-relaxed">
                      <li>تواصل مع إدارة المدرسة أو المشرف الأكاديمي التابع لها الابن.</li>
                      <li>تزويد المدرسة برقم السجل المدني لولي الأمر ورقم الهوية الوطنية للطالب لمطابقة بيانات نظام نور.</li>
                      <li>بمجرد اعتماد المشرف للعلاقة في نظام إدارة المدرسة، ستظهر بيانات الابن ونتائجه وتقاريره الأسبوعية تلقائياً في هذه اللوحة دون الحاجة لأي إدخال يدوي.</li>
                    </ol>
                  </div>

                  <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-xs font-bold text-blue-900 leading-relaxed">
                    ℹ️ <strong>حماية الخصوصية:</strong> منصة المئة لا تتيح الربط الذاتي المفتوح عبر المتصفح لمنع الوصول غير المصرح به إلى سجلات درجات وتقارير الطلاب.
                  </div>
                </div>
              </section>
            )}

            {/* TAB 6: APPROVALS */}
            {tab === 'approvals' && (
              <section className="rounded-3xl border border-slate-100 bg-white p-5 sm:p-6 shadow-xs animate-fade-in">
                <div className="border-b border-slate-100 pb-4 mb-5">
                  <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="text-emerald-600" size={22} /> الموافقات وطلبات السداد الأبوية
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 font-bold">
                    مراجعة واعتماد أو رفض طلبات الشراء والاشتراكات المعلقة للأبناء المرتبطين.
                  </p>
                </div>

                {approvalsError ? (
                  <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                    {approvalsError}
                  </div>
                ) : null}

                <div className="space-y-4">
                  {approvalsLoading ? (
                    <Loading />
                  ) : approvals.length > 0 ? (
                    approvals.map((appr) => (
                      <div
                        key={appr.id}
                        data-testid="parent-approval-card"
                        className="rounded-2xl border border-slate-100 bg-slate-50/60 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-800">
                              {appr.productType}
                            </span>
                            <span className="text-xs font-bold text-slate-500">الطالب: {appr.studentName}</span>
                            <span className="text-xs text-slate-400 font-bold">{date(appr.createdAt)}</span>
                          </div>
                          <h3 className="mt-2 text-base font-black text-slate-900">{appr.productName}</h3>
                          <p className="mt-1 text-xs font-bold text-slate-600">
                            المبلغ: {(appr.finalAmountMinor / 100).toFixed(2)} {appr.currency}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={approvalBusyId === appr.id}
                            onClick={() => void handleApprovalDecision(appr, 'approved')}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-black text-white disabled:opacity-50"
                          >
                            <Check size={14} />
                            <span>موافقة</span>
                          </button>
                          <button
                            type="button"
                            disabled={approvalBusyId === appr.id}
                            onClick={() => void handleApprovalDecision(appr, 'rejected')}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 px-3.5 py-2 text-xs font-black text-rose-700 disabled:opacity-50"
                          >
                            <XCircle size={14} />
                            <span>رفض</span>
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
                      <ShieldCheck className="mx-auto mb-2 text-slate-300" size={32} />
                      <div className="text-sm font-black text-slate-700">لا توجد طلبات موافقات أو تراخيص مسجلة حالياً</div>
                      <p className="mt-1 text-xs font-bold text-slate-500">
                        ستظهر هنا أي طلبات شراء أو موافقات معلقة للأبناء المرتبطين بحسابك.
                      </p>
                    </div>
                  )}
                </div>
                <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs font-bold text-slate-500 text-center border border-slate-100">
                  ملاحظة: نماذج التراخيص الموقعة يتم تسليمها مباشرة لإدارة المدرسة المعنية وفق الإجراءات النظامية.
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function ChildSelector({ children, selectedId, onSelect }: { children: ParentChildSummary[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
      {children.map((child) => (
        <button
          key={child.studentId}
          type="button"
          onClick={() => onSelect(child.studentId)}
          className={`shrink-0 rounded-2xl border px-4 py-2 text-xs font-black transition-all ${
            selectedId === child.studentId ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          {child.name}
        </button>
      ))}
    </div>
  );
}

function ChildCard({ child, onResults, onSkills }: { child: ParentChildSummary; onResults: () => void; onSkills: () => void }) {
  const latest = child.recentResults[0];
  return (
    <article data-testid="parent-child-card" className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl bg-emerald-100 font-black text-emerald-800">
            {child.avatarUrl && child.avatarUrl.trim() !== '' ? <img src={child.avatarUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : child.name.slice(0, 1)}
          </div>
          <div>
            <h2 className="font-black text-slate-900 text-sm">{child.name}</h2>
            <div className="mt-0.5 text-[11px] font-bold text-slate-400">
              {child.schoolIds.length ? 'مدارس المئة النموذجية الأهلية' : 'علاقة ولي أمر موثقة'}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-blue-50/70 p-3 border border-blue-100/50">
            <div className="text-[10px] font-bold text-blue-700">آخر نتيجة اختبار</div>
            <div className="mt-1 text-xl font-black text-blue-900">{latest ? score(latest.score) : '—'}</div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3 border border-slate-100">
            <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <Clock3 size={11} /> وقت التقييم الأسبوعي
            </div>
            <div className="mt-1 text-xl font-black text-slate-900">{child.weeklyStudyMinutes} دقيقة</div>
          </div>
        </div>

        <div className="mt-3 rounded-2xl bg-indigo-50/70 p-3 text-xs font-bold leading-5 text-indigo-900 border border-indigo-100/50">
          {child.nextAction || 'لا توجد خطوة علاجية مطلوبة حالياً.'}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex gap-2">
        <button
          type="button"
          onClick={onResults}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-2 text-xs font-black text-white transition-all"
        >
          النتائج <ChevronLeft size={13} />
        </button>
        <button
          type="button"
          onClick={onSkills}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-black text-slate-700 transition-all"
        >
          <BookOpen size={13} /> المهارات
        </button>
      </div>
    </article>
  );
}

function Loading() {
  return (
    <div className="flex items-center justify-center gap-2 p-10 font-bold text-slate-400">
      <Loader2 size={18} className="animate-spin text-emerald-600" />
      <span>جاري تحميل البيانات...</span>
    </div>
  );
}
