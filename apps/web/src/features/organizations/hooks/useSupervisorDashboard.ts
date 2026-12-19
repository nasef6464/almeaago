import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, BarChart3, ClipboardList, Target, Users, Video } from 'lucide-react';
import { apiFetch } from '../../../shared/api/http';
import { useAuth } from '../../auth/state/AuthProvider';
import { reportingClient } from '../../reporting/api/reporting-client';
import type { ReportingOverview } from '../../reporting/api/reporting-types';
import {
  OrganizationsApiError,
  organizationsClient,
  type RosterMember,
  type SchoolClass,
  type SchoolContext,
} from '../api/organizations-client';

export type SupervisorTab =
  | 'overview'
  | 'students'
  | 'live-sessions'
  | 'tests'
  | 'live-monitoring'
  | 'skills'
  | 'reports';

export type LiveMonitoringSession = {
  id: string;
  title: string;
  status: string;
  participantsCount?: number;
  pin?: string;
};

export const SUPERVISOR_TABS: { id: SupervisorTab; label: string; icon: typeof Users }[] = [
  { id: 'overview', label: 'الملخص العام', icon: BarChart3 },
  { id: 'students', label: 'تعلم الطلاب وجاهزيتهم', icon: Users },
  { id: 'live-sessions', label: 'الحصص المباشرة', icon: Video },
  { id: 'tests', label: 'الاختبارات والتحليل', icon: ClipboardList },
  { id: 'live-monitoring', label: 'المراقبة الحية', icon: Activity },
  { id: 'skills', label: 'خريطة المهارات', icon: Target },
  { id: 'reports', label: 'تقارير الأداء', icon: ClipboardList },
];

export const SUPERVISOR_ENABLED_TABS = new Set<SupervisorTab>([
  'overview',
  'students',
  'live-sessions',
  'tests',
  'live-monitoring',
  'skills',
  'reports',
]);

export const SUPERVISOR_GROUPS = [
  { label: 'الرئيسية', ids: ['overview'] },
  { label: 'الطلاب والحصص', ids: ['students', 'live-sessions'] },
  { label: 'الاختبارات والمراقبة', ids: ['tests', 'live-monitoring'] },
  { label: 'المهارات والتقارير', ids: ['skills', 'reports'] },
];

export const SUPERVISOR_PAGE_SIZE = 20;

export function useSupervisorDashboard() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();

  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: SupervisorTab = SUPERVISOR_TABS.some(
    (item) => item.id === requested && SUPERVISOR_ENABLED_TABS.has(item.id),
  )
    ? (requested as SupervisorTab)
    : 'students';
  const activeGroup = SUPERVISOR_GROUPS.find((group) => group.ids.includes(tab))?.label || '';
  const [userExpandedGroup, setUserExpandedGroup] = useState<string | null>(null);
  const [prevTab, setPrevTab] = useState(tab);
  const [liveMonitoringSessions, setLiveMonitoringSessions] = useState<LiveMonitoringSession[]>([]);
  const [liveMonitoringSchoolId, setLiveMonitoringSchoolId] = useState('');
  const [liveMonitoringLoaded, setLiveMonitoringLoaded] = useState(false);
  const [liveMonitoringBusy, setLiveMonitoringBusy] = useState(false);
  const [liveMonitoringError, setLiveMonitoringError] = useState('');
  const [liveMonitoringReload, setLiveMonitoringReload] = useState(0);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertBody, setAlertBody] = useState('');
  const [alertSending, setAlertSending] = useState(false);
  const [alertFeedback, setAlertFeedback] = useState('');
  const [prevParams, setPrevParams] = useState(params.toString());

  if (prevParams !== params.toString()) {
    setPrevParams(params.toString());
    setUserExpandedGroup(null);
  }
  if (prevTab !== tab) {
    setPrevTab(tab);
    setUserExpandedGroup(null);
  }

  const expandedGroup = userExpandedGroup !== null ? userExpandedGroup : activeGroup;
  const authorized = Boolean(user?.roles.includes('supervisor'));
  const [contexts, setContexts] = useState<SchoolContext[]>([]);
  const [scopeOwner, setScopeOwner] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [scopeBusy, setScopeBusy] = useState(true);
  const [scopeError, setScopeError] = useState('');
  const [scopeReload, setScopeReload] = useState(0);

  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [rosterSchoolId, setRosterSchoolId] = useState('');
  const [rosterBusy, setRosterBusy] = useState(false);
  const [rosterError, setRosterError] = useState('');
  const [rosterReload, setRosterReload] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [classSnapshot, setClassSnapshot] = useState<{
    schoolId: string;
    owner: string;
    classes: SchoolClass[];
    failed?: boolean;
  } | null>(null);
  const [classReload, setClassReload] = useState(0);
  const [transferPending, setTransferPending] = useState('');
  const [transferNotice, setTransferNotice] = useState<{
    schoolId: string;
    owner: string;
    failed: boolean;
    text: string;
  } | null>(null);
  const [overviewReport, setOverviewReport] = useState<ReportingOverview | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const visibleContexts = scopeOwner === user?.id ? contexts : [];
  const currentSchool = visibleContexts.find((item) => item.schoolId === schoolId);
  const visibleRoster =
    !scopeBusy && !scopeError && !rosterError && rosterSchoolId === schoolId ? roster : [];
  const classLoadFailed =
    classSnapshot?.schoolId === schoolId &&
    classSnapshot.owner === user?.id &&
    classSnapshot.failed;
  const classes = useMemo(
    () =>
      currentSchool && classSnapshot?.schoolId === schoolId && classSnapshot.owner === user?.id
        ? classSnapshot.classes
        : [],
    [currentSchool, classSnapshot, schoolId, user?.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    setContexts([]);
    setScopeOwner('');
    setRoster([]);
    setRosterSchoolId('');
    setTotal(0);
    setRosterError('');
    setScopeError('');
    if (authLoading || !authorized) {
      setSchoolId('');
      setScopeBusy(false);
      return () => controller.abort();
    }
    setScopeBusy(true);
    organizationsClient
      .contexts(controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        const allowed = response.contexts.filter((item) => item.role === 'supervisor');
        setContexts(allowed);
        setScopeOwner(user?.id || '');
        setSchoolId((current) =>
          allowed.some((item) => item.schoolId === current)
            ? current
            : allowed[0]?.schoolId || '',
        );
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setContexts([]);
        setScopeOwner('');
        setScopeError(cause instanceof Error ? cause.message : 'تعذر تحميل نطاق الإشراف');
      })
      .finally(() => {
        if (!controller.signal.aborted) setScopeBusy(false);
      });
    return () => controller.abort();
  }, [authLoading, authorized, user?.id, scopeReload]);

  useEffect(() => {
    const controller = new AbortController();
    if (page === 1) {
      setRoster([]);
      setRosterSchoolId('');
      setTotal(0);
    }
    setRosterError('');
    if (scopeBusy || scopeError || !currentSchool || !authorized || tab !== 'students') {
      setRosterBusy(false);
      return () => controller.abort();
    }
    setRosterBusy(true);
    organizationsClient
      .supervisorRoster(schoolId, search, page, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        const members = response.members.filter((member) => member.roles.includes('student'));
        setRoster((previous) => (page === 1 ? members : [...previous, ...members]));
        setTotal(response.pagination.total);
        setRosterSchoolId(schoolId);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (page === 1) {
          setRoster([]);
          setRosterSchoolId('');
        }
        setRosterError(cause instanceof Error ? cause.message : 'تعذر تحميل الطلاب');
      })
      .finally(() => {
        if (!controller.signal.aborted) setRosterBusy(false);
      });
    return () => controller.abort();
  }, [
    scopeBusy,
    scopeError,
    currentSchool?.schoolId,
    schoolId,
    authorized,
    tab,
    search,
    page,
    rosterReload,
  ]);

  useEffect(() => {
    if (!currentSchool || !user?.id || !['students', 'tests'].includes(tab)) {
      return;
    }
    const owner = user.id;
    const controller = new AbortController();
    async function loadClasses() {
      const first = await organizationsClient.classes(schoolId, controller.signal);
      const rows = [...first.classes];
      if (tab === 'students') {
        for (let index = 2; index <= first.pagination.totalPages; index++) {
          const next = await organizationsClient.classes(schoolId, controller.signal, index);
          rows.push(...next.classes);
        }
      }
      if (!controller.signal.aborted) setClassSnapshot({ schoolId, owner, classes: rows });
    }
    void loadClasses().catch(() => {
      if (!controller.signal.aborted)
        setClassSnapshot({ schoolId, owner, classes: [], failed: true });
    });
    return () => controller.abort();
  }, [currentSchool, schoolId, tab, user?.id, classReload]);

  async function moveStudent(member: RosterMember, fromClassId: string, destination: SchoolClass) {
    if (!currentSchool || !user?.id || transferPending) return;
    if (!window.confirm(`هل تريد نقل ${member.name} إلى ${destination.name}؟`)) return;
    const owner = user.id;
    setTransferPending(member.userId);
    setTransferNotice(null);
    try {
      await organizationsClient.supervisorMoveStudent(
        schoolId,
        member.userId,
        { fromClassId, classId: destination.id },
        await getCsrfToken(),
      );
      setTransferNotice({
        schoolId,
        owner,
        failed: false,
        text: `تم نقل ${member.name} إلى ${destination.name}.`,
      });
      setPage(1);
      setRosterReload((previous) => previous + 1);
    } catch (error) {
      const stale = error instanceof OrganizationsApiError && [403, 409].includes(error.status);
      const text = stale ? error.message : 'تعذر نقل الطالب. حاول مرة أخرى.';
      setTransferNotice({ schoolId, owner, failed: true, text });
      if (stale) {
        setClassSnapshot(null);
        setClassReload((previous) => previous + 1);
        setPage(1);
        setRosterReload((previous) => previous + 1);
      }
    } finally {
      setTransferPending('');
    }
  }

  useEffect(() => {
    if (!schoolId || !authorized || tab !== 'overview') {
      return;
    }
    const controller = new AbortController();
    reportingClient
      .overview({ schoolId }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setOverviewReport(res);
      })
      .catch(() => {
        if (!controller.signal.aborted) setOverviewReport(null);
      });
    return () => controller.abort();
  }, [schoolId, authorized, tab]);

  useEffect(() => {
    setLiveMonitoringSessions([]);
    setLiveMonitoringSchoolId('');
    setLiveMonitoringLoaded(false);
    setLiveMonitoringError('');
    if (!schoolId || !authorized || tab !== 'live-monitoring') {
      setLiveMonitoringBusy(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    const fetchLive = async () => {
      setLiveMonitoringBusy(true);
      setLiveMonitoringError('');
      try {
        const res = await apiFetch(
          `/api/v1/classroom/teacher/sessions?schoolId=${encodeURIComponent(schoolId)}`,
          {
            credentials: 'include',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          },
        );
        if (!res.ok) throw new Error('تعذر تحميل جلسات المراقبة الحية');
        const data = (await res.json()) as { sessions?: LiveMonitoringSession[] };
        if (active && !controller.signal.aborted) {
          const rows = Array.isArray(data.sessions) ? data.sessions : [];
          setLiveMonitoringSessions(
            rows.filter((s) => s.status === 'live' || s.status === 'active'),
          );
          setLiveMonitoringSchoolId(schoolId);
          setLiveMonitoringLoaded(true);
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (active) {
          setLiveMonitoringSessions([]);
          setLiveMonitoringSchoolId('');
          setLiveMonitoringLoaded(false);
          setLiveMonitoringError(
            err instanceof Error ? err.message : 'تعذر تحميل جلسات المراقبة الحية',
          );
        }
      } finally {
        if (active) setLiveMonitoringBusy(false);
      }
    };
    void fetchLive();
    const timer = setInterval(() => void fetchLive(), 10000);
    return () => {
      active = false;
      clearInterval(timer);
      controller.abort();
    };
  }, [schoolId, authorized, tab, liveMonitoringReload]);

  const sendStudentAlert = async () => {
    if (!schoolId || !alertTitle.trim() || !alertBody.trim() || visibleRoster.length === 0) return;
    setAlertSending(true);
    setAlertFeedback('');
    try {
      const csrf = await getCsrfToken();
      const res = await apiFetch('/api/v1/notifications/admin/send', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({
          title: alertTitle.trim(),
          body: alertBody.trim(),
          channels: ['in_app'],
          recipientUserIds: visibleRoster.slice(0, 50).map((m) => m.userId),
        }),
      });
      if (!res.ok) throw new Error('تعذر إرسال التنبيه للطلاب');
      setAlertTitle('');
      setAlertBody('');
      setAlertFeedback('✅ تم إرسال التنبيه لطلاب النطاق بنجاح.');
    } catch (err: unknown) {
      setAlertFeedback(`❌ ${err instanceof Error ? err.message : 'تعذر إرسال التنبيه'}`);
    } finally {
      setAlertSending(false);
    }
  };

  const selectedStudent = selectedStudentId
    ? visibleRoster.find((member) => member.userId === selectedStudentId)
    : undefined;
  const selectedStudentClassNames = selectedStudent
    ? classes
        .filter((schoolClass) => selectedStudent.classIds?.includes(schoolClass.id))
        .map((schoolClass) => schoolClass.name)
    : [];
  const scopedReportsHref = currentSchool
    ? `/reports?${new URLSearchParams({ schoolId: currentSchool.schoolId })}`
    : null;

  function selectTab(next: SupervisorTab) {
    if (!SUPERVISOR_ENABLED_TABS.has(next)) return;
    if (next === 'students') setPage(1);
    setUserExpandedGroup(null);
    setParams((previous) => {
      const updated = new URLSearchParams(previous);
      if (next === 'students') updated.delete('tab');
      else updated.set('tab', next);
      return updated;
    });
  }

  function handleSelectSchool(nextSchoolId: string) {
    setTransferNotice(null);
    setSelectedStudentId(null);
    setSchoolId(nextSchoolId);
    setRosterSchoolId('');
    setRoster([]);
    setTotal(0);
    setPage(1);
  }

  return {
    user,
    authLoading,
    authorized,
    tab,
    expandedGroup,
    setUserExpandedGroup,
    selectTab,
    visibleContexts,
    currentSchool,
    schoolId,
    handleSelectSchool,
    scopeBusy,
    scopeError,
    retryScope: () => setScopeReload((n) => n + 1),
    visibleRoster,
    rosterBusy,
    rosterError,
    retryRoster: () => setRosterReload((n) => n + 1),
    search,
    setSearch: (value: string) => {
      setSearch(value);
      setPage(1);
      setRosterSchoolId('');
    },
    page,
    setPage,
    resetRosterPage: () => {
      setPage(1);
      setRoster([]);
      setRosterSchoolId('');
    },
    total,
    classes,
    classLoadFailed,
    retryClasses: () => {
      setClassSnapshot(null);
      setClassReload((previous) => previous + 1);
    },
    transferPending,
    transferNotice,
    moveStudent,
    overviewReport,
    liveMonitoringSessions: liveMonitoringSchoolId === schoolId ? liveMonitoringSessions : [],
    liveMonitoringLoaded: liveMonitoringSchoolId === schoolId && liveMonitoringLoaded,
    liveMonitoringBusy,
    liveMonitoringError,
    retryLiveMonitoring: () => setLiveMonitoringReload((previous) => previous + 1),
    alertTitle,
    setAlertTitle,
    alertBody,
    setAlertBody,
    alertSending,
    alertFeedback,
    sendStudentAlert,
    selectedStudent,
    selectedStudentId,
    setSelectedStudentId,
    selectedStudentClassNames,
    scopedReportsHref,
  };
}
