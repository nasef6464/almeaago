import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { notificationClient } from '../../notifications/api/notification-client';
import type { NotificationPreferences } from '../../notifications/api/notification-types';
import { parentsClient } from '../api/parents-client';
import type {
  ParentDashboard,
  ParentPaymentApproval,
  ParentResultPage,
  ParentWeeklyReport,
  RecentlyUnlinkedStudent,
} from '../api/parents-types';
import {
  formatParentDate,
  describeParentWeeklyAverage,
  describeParentSkillEvidence,
  parentSkillDisplay,
  type ParentTab,
} from '../pages/parent-dashboard/parentDashboardHelpers';

export function useParentDashboard() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [data, setData] = useState<ParentDashboard | null>(null);
  const [tab, setTab] = useState<ParentTab>('overview');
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
  const copiedTimerRef = useRef<number | null>(null);
  const copiedCoachTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const scheduleTimeout = (
    timerRef: MutableRefObject<number | null>,
    callback: () => void,
    delayMs: number,
  ) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      callback();
    }, delayMs);
  };

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      if (copiedCoachTimerRef.current !== null) window.clearTimeout(copiedCoachTimerRef.current);
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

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

  const selected = useMemo(
    () => data?.children.find((x) => x.studentId === selectedId) || data?.children[0] || null,
    [data, selectedId],
  );
  const priority = useMemo(
    () =>
      data?.children
        .flatMap((child) => child.weakSkills.map((skill) => ({ child, skill })))
        .sort((a,b)=>{const am=describeParentSkillEvidence(a.skill).measured,bm=describeParentSkillEvidence(b.skill).measured;return am===bm?(am?a.skill.mastery-b.skill.mastery:a.skill.skillName.localeCompare(b.skill.skillName,"ar")):am?-1:1;})
        .slice(0, 3) || [],
    [data],
  );

  const coachRecommendation = useMemo(() => {
    if (!selected) return 'استمر في التحفيز الهادئ ومتابعة حل الاختبارات الدورية بانتظام.';
    if (selected.weakSkills.length > 0) {
      const lead=selected.weakSkills[0];return `مهارة (${lead.skillName}): ${describeParentSkillEvidence(lead).action}`;
    }
    if (!selected.hasLearningEvidence) {
      return 'بيانات غير كافية عن مهارات هذا الطالب بعد — فلا يمكن الحكم على مستوى الإتقان.';
    }
    return 'لا تظهر مهارات تستوفي شرط المتابعة في السجل الحالي. راجع قياسًا مستقلاً وحديثًا؛ لا تكفي هذه الشواهد للحكم على الجاهزية.';
  }, [selected]);

  const weeklySummaryText = useMemo(() => {
    if (!weekly) return '';
    return [
      'ملخص متابعة ولي الأمر - منصة المئة',
      `الفترة: ${formatParentDate(weekly.periodStart)} — ${formatParentDate(weekly.periodEnd)}`,
      ...weekly.children.flatMap((row) => [
        `${row.name}: ${row.assessmentCount} اختبار · المتوسط ${describeParentWeeklyAverage(row.assessmentCount, row.averageScore).display} · ${row.studyMinutes} دقيقة تقييم`,
        row.weakSkills.length
          ? `أولوية المهارات: ${row.weakSkills.slice(0, 3).map((skill) => `${skill.skillName} ${parentSkillDisplay(skill)}`).join('، ')}`
          : 'لا توجد مهارات تستوفي شرط المتابعة في السجل الحالي.',
        `الخطوة التالية: ${row.weakSkills.length?describeParentSkillEvidence(row.weakSkills[0]).action:'استمرار المتابعة الهادئة وإعادة القياس عند توفر دليل جديد.'}`,
      ]),
    ].join('\n');
  }, [weekly]);

  async function copyWeeklySummary() {
    if (!weeklySummaryText) return;
    try {
      await navigator.clipboard.writeText(weeklySummaryText);
      setCopied(true);
      scheduleTimeout(copiedTimerRef, () => setCopied(false), 2000);
    } catch {
      setError('تعذر نسخ الملخص على هذا المتصفح.');
    }
  }

  async function copyCoachRecommendation() {
    try {
      await navigator.clipboard.writeText(coachRecommendation);
      setCopiedCoach(true);
      scheduleTimeout(copiedCoachTimerRef, () => setCopiedCoach(false), 2000);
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
      setFeedback(
        out.preferences.parentWhatsAppDigestEnabled
          ? '✅ تم حفظ تفعيل ملخصات واتساب الأسبوعية (يتطلب رقم هاتف ومزود واتساب مهيأ).'
          : 'تم حفظ إيقاف ملخصات واتساب الأسبوعية.',
      );
      scheduleTimeout(feedbackTimerRef, () => setFeedback(''), 3500);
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
      setFeedback(sent.message || '✅ تم إرسال التقرير الأسبوعي إلى صندوق الإشعارات بنجاح.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إرسال التقرير الأسبوعي حالياً.');
    } finally {
      setRequestReportLoading(false);
      scheduleTimeout(feedbackTimerRef, () => setFeedback(''), 4500);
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
      setFeedback(res.message || (decision === 'approved' ? 'تم اعتماد الطلب بنجاح.' : 'تم رفض الطلب بنجاح.'));
      scheduleTimeout(feedbackTimerRef, () => setFeedback(''), 3500);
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
      setFeedback(res.message || 'تمت استعادة ربط الطالب كما كان.');
      setReload((x) => x + 1);
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : 'تعذر التراجع عن إلغاء الربط');
    } finally {
      setUnlinkBusyId('');
    }
  };

  return {
    user,
    authLoading,
    data,
    tab,
    setTab,
    selectedId,
    setSelectedId,
    results,
    resultsStudentId,
    weekly,
    busy,
    detailBusy,
    error,
    copied,
    copiedCoach,
    reloadDashboard: () => setReload((x) => x + 1),
    preferences,
    prefLoading,
    prefSaving,
    prefError,
    requestReportLoading,
    feedback,
    setFeedback,
    approvals,
    approvalsLoading,
    approvalsError,
    approvalBusyId,
    unlinkBusyId,
    linkError,
    setLinkError,
    unlinkTarget,
    setUnlinkTarget,
    unlinkConfirmName,
    setUnlinkConfirmName,
    recentlyUnlinked,
    selected,
    priority,
    coachRecommendation,
    copyWeeklySummary,
    copyCoachRecommendation,
    handleToggleWhatsappDigest,
    handleRequestWeeklyReport,
    handleApprovalDecision,
    handleUnlinkStudent,
    handleUndoUnlink,
  };
}
