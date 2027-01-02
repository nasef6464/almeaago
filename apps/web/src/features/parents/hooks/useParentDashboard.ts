import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { hasPersona } from '../../auth/utils/role-guard';
import { notificationClient } from '../../notifications/api/notification-client';
import type { NotificationPreferences } from '../../notifications/api/notification-types';
import { parentsClient } from '../api/parents-client';
import {
  clearWeeklyReportOperation,
  weeklyReportOperationId,
} from '../utils/weeklyReportOperation';
import type {
  ParentDashboard,
  ParentPaymentApproval,
  ParentWeeklyReport,
  RecentlyUnlinkedStudent,
} from '../api/parents-types';
import {
  describeParentSkillEvidence,
  parentWeeklySummaryText,
  type ParentTab,
} from '../pages/parent-dashboard/parentDashboardHelpers';

export function useParentDashboard() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [rawData, setData] = useState<ParentDashboard | null>(null);
  const [dataOwnerKey, setDataOwnerKey] = useState('');
  const [tab, setTab] = useState<ParentTab>('overview');
  const [selectedId, setSelectedId] = useState('');
  const [weekly, setWeekly] = useState<ParentWeeklyReport | null>(null);
  const [dashboardBusy, setBusy] = useState(true);
  const [detailBusy, setDetailBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedCoach, setCopiedCoach] = useState(false);
  const [reload, setReload] = useState(0);
  const [cursor, setCursor] = useState({ owner: '', page: 1 });
  const owner = user?.id || '';
  const childPage = cursor.owner === owner ? cursor.page : 1;
  const dashboardKey = JSON.stringify([owner, reload, childPage]);
  const data = !authLoading && hasPersona(user, 'parent') && dataOwnerKey === dashboardKey ? rawData : null;
  const busy = dashboardBusy || dataOwnerKey !== dashboardKey;

  // WhatsApp & Digest Settings (persisted via /api/v1/notifications/me/preferences)
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [prefLoading, setPrefLoading] = useState(true);
  const [prefSaving, setPrefSaving] = useState(false);
  const [prefError, setPrefError] = useState('');
  const [requestReportLoading, setRequestReportLoading] = useState(false);
  const [feedback, setFeedback] = useState('');

  // Parent Approvals State (populated from GET /api/v1/parents/approvals).
  // Loaded once per parent/reload alongside the dashboard so the tab counter
  // is correct on first load; keyed like the dashboard so a previous
  // parent's approvals never leak into another parent's counter.
  const isParent = hasPersona(user, 'parent');
  const approvalsKey = JSON.stringify([owner, reload]);
  const [approvals, setApprovals] = useState<ParentPaymentApproval[]>([]);
  const [approvalsOwnerKey, setApprovalsOwnerKey] = useState('');
  const [approvalsLoading, setApprovalsLoading] = useState(false);
  const [approvalsError, setApprovalsError] = useState('');
  // Load state for the tab counter only: until the fetch for the current
  // parent/reload succeeds, the pending count is unknown, so the tab must
  // show a loading/error indicator instead of a misleading (0). A failed
  // approve/reject decision sets approvalsError but leaves this 'ready',
  // because the already-loaded count is still known.
  const [approvalsLoadState, setApprovalsLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const approvalsCurrent = approvalsOwnerKey === approvalsKey;
  const [approvalBusyId, setApprovalBusyId] = useState('');
  const [unlinkBusyId, setUnlinkBusyId] = useState('');
  const [linkError, setLinkError] = useState('');
  const [unlinkTarget, setUnlinkTarget] = useState<{ studentId: string; name: string } | null>(null);
  const [unlinkConfirmName, setUnlinkConfirmName] = useState('');
  const [recentlyUnlinked, setRecentlyUnlinked] = useState<RecentlyUnlinkedStudent[]>([]);
  const pendingApprovalsRef = useRef<{
    key: string;
    controller: AbortController;
    promise: Promise<{ items: ParentPaymentApproval[] }>;
    subscriber: symbol;
  } | null>(null);
  const pendingDashboardRef = useRef<{
    key: string;
    controller: AbortController;
    promise: Promise<ParentDashboard>;
    subscriber: symbol;
  } | null>(null);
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
    if (authLoading || !isParent) return;
    // Share the in-flight GET for this dashboardKey (same pattern as
    // approvals below): React StrictMode re-subscribes immediately, and a
    // fresh `user` object identity must not issue a second dashboard read
    // for the same parent/reload/page. Dependencies stay primitive
    // (isParent/owner/dashboardKey) for the same reason.
    const subscriber = Symbol('parent-dashboard');
    if (pendingDashboardRef.current?.key !== dashboardKey) {
      pendingDashboardRef.current?.controller.abort();
      const controller = new AbortController();
      const promise = parentsClient.dashboard(childPage, 20, controller.signal);
      pendingDashboardRef.current = { key: dashboardKey, controller, promise, subscriber };
    }
    const request = pendingDashboardRef.current;
    request.subscriber = subscriber;
    setBusy(true);
    setError('');
    setData(null);
    setWeekly(null);
    let active = true;
    request.promise
      .then((row) => {
        if (!active || request.controller.signal.aborted) return;
        if (row.page !== childPage) throw new Error('تعذر التحقق من صفحة الأبناء');
        // Unlinking (also in another session) can remove the last item on a later page.
        // Never publish that empty page as a childless account; return to page one.
        // If that refetch fails, the error state below offers a retry on page one.
        if (childPage > 1 && row.children.length === 0) {
          setCursor({ owner, page: 1 });
          return;
        }
        setData(row);
        setDataOwnerKey(dashboardKey);
        setSelectedId((current) => row.children.some((x) => x.studentId === current) ? current : (row.children[0]?.studentId || ''));
      })
      .catch((e) => {
        if (active && !request.controller.signal.aborted) {
          setData(null);
          setDataOwnerKey(dashboardKey);
          setError(e instanceof Error ? e.message : 'تعذر تحميل متابعة الأبناء');
        }
      })
      .finally(() => {
        if (active && !request.controller.signal.aborted) setBusy(false);
        if (pendingDashboardRef.current === request && request.subscriber === subscriber) {
          pendingDashboardRef.current = null;
        }
      });
    return () => {
      active = false;
      // Cancel only if no newer subscriber took over this request (actual
      // unmount or a changed key); a StrictMode remount shares it instead.
      queueMicrotask(() => {
        if (pendingDashboardRef.current === request && request.subscriber === subscriber) {
          request.controller.abort();
          pendingDashboardRef.current = null;
        }
      });
    };
  }, [authLoading, isParent, dashboardKey, childPage, owner]);

  const hasParentRole = Boolean(user?.roles.includes('parent'));
  useEffect(() => {
    if (authLoading || !hasParentRole) return;
    const controller = new AbortController();
    setRecentlyUnlinked([]);
    parentsClient.recentlyUnlinked(controller.signal)
      .then((row) => { if (!controller.signal.aborted) setRecentlyUnlinked(row.items); })
      .catch(() => { if (!controller.signal.aborted) setRecentlyUnlinked([]); });
    return () => controller.abort();
  }, [authLoading, reload, hasParentRole, owner]);

  useEffect(() => {
    if (authLoading || !isParent) return;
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
  }, [authLoading, reload, isParent, owner]);

  useEffect(() => {
    if (tab === 'results' && data) setError(''); // Results own their page-specific error state.
  }, [tab, data, selectedId]);

  useEffect(() => {
    if (tab !== 'report' || !data?.children.length) {
      setWeekly(null);
      return;
    }
    const controller = new AbortController();
    setDetailBusy(true);
    setError('');
    setWeekly(null);
    parentsClient.weeklyReport(childPage, 20, controller.signal)
      .then((row) => {
        if (controller.signal.aborted) return;
        if (row.page !== childPage || row.children.some(child => !data.children.some(c => c.studentId === child.studentId))) {
          throw new Error('تغيّر ارتباط الأبناء. حدّث اللوحة لعرض التقرير.');
        }
        setWeekly(row);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل التقرير الأسبوعي');
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailBusy(false);
      });
    return () => controller.abort();
  }, [tab, data, childPage]);

  // Fetch approvals once when the dashboard loads (and on explicit reload),
  // not when the approvals tab opens: the tab label shows the pending count,
  // so it must be right before the tab is ever opened. Tab visits and child
  // paging reuse this result instead of refetching. A failure only sets the
  // approvals-tab error; it never blanks the dashboard.
  useEffect(() => {
    if (authLoading || !isParent || !owner) return;
    const subscriber = Symbol('parent-approvals');
    if (pendingApprovalsRef.current?.key !== approvalsKey) {
      pendingApprovalsRef.current?.controller.abort();
      const controller = new AbortController();
      const promise = parentsClient.approvals(controller.signal);
      pendingApprovalsRef.current = { key: approvalsKey, controller, promise, subscriber };
    }
    const request = pendingApprovalsRef.current;
    request.subscriber = subscriber;
    setApprovalsOwnerKey(approvalsKey);
    setApprovals([]);
    setApprovalsLoading(true);
    setApprovalsLoadState('loading');
    setApprovalsError('');
    let active = true;
    request.promise
      .then((res) => {
        if (active && !request.controller.signal.aborted) {
          setApprovals(res.items || []);
          setApprovalsLoadState('ready');
        }
      })
      .catch((e) => {
        if (active && !request.controller.signal.aborted) {
          setApprovals([]);
          setApprovalsLoadState('error');
          setApprovalsError(e instanceof Error ? e.message : 'تعذر تحميل طلبات الموافقات الأبوية');
        }
      })
      .finally(() => {
        if (active && !request.controller.signal.aborted) setApprovalsLoading(false);
        if (pendingApprovalsRef.current === request && request.subscriber === subscriber) {
          pendingApprovalsRef.current = null;
        }
      });
    return () => {
      active = false;
      // React StrictMode immediately re-subscribes to the same key. Share
      // that in-flight GET instead of issuing a second one, but cancel on
      // actual unmount or a changed parent/reload key.
      queueMicrotask(() => {
        if (pendingApprovalsRef.current === request && request.subscriber === subscriber) {
          request.controller.abort();
          pendingApprovalsRef.current = null;
        }
      });
    };
  }, [authLoading, isParent, owner, approvalsKey]);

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

  const weeklySummaryText = useMemo(() => weekly ? parentWeeklySummaryText(weekly) : '', [weekly]);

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
    if (requestReportLoading) return;
    setRequestReportLoading(true);
    setError('');
    // One stable operation identity per send intent: kept in session
    // storage across retries/reloads and cleared only after the server
    // confirms completion, so a lost response resumes without duplicates.
    const operationOwner = owner || 'parent';
    let operationId = '';
    try {
      operationId = weeklyReportOperationId(window.sessionStorage, operationOwner);
      const csrf = await getCsrfToken();
      const sent = await parentsClient.sendWeeklyReport(csrf, operationId);
      clearWeeklyReportOperation(window.sessionStorage, operationOwner);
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
    childPage,
    changeChildPage: (page: number) => {
      setCursor({ owner, page });
      setUnlinkTarget(null);
      setUnlinkConfirmName('');
      setLinkError('');
      setCopied(false);
      setCopiedCoach(false);
    },
    selectedId,
    setSelectedId,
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
    approvals: approvalsCurrent ? approvals : [],
    // Before the effect for the current key runs (first paint, parent switch)
    // approvals are still unknown: report loading, never an empty result.
    approvalsLoading: !approvalsCurrent || approvalsLoading,
    approvalsStatus: approvalsCurrent ? approvalsLoadState : 'loading',
    approvalsError: approvalsCurrent ? approvalsError : '',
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
