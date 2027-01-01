import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, BarChart3, ClipboardList, Target, Users, Video } from 'lucide-react';
import { classroomClient } from '../../classroom/api/classroom-client';
import type { ClassroomSession } from '../../classroom/api/classroom-types';
import { useAuth } from '../../auth/state/AuthProvider';
import { hasPersona } from '../../auth/utils/role-guard';
import { useSupervisorOverviewReport } from './useSupervisorOverviewReport';
import {
  OrganizationsApiError,
  organizationsClient,
  type RosterMember,
  type SchoolClass,
  type SchoolContext,
} from '../api/organizations-client';
import { useConfirmDialog } from '../../../shared/components/ConfirmDialog';

export type SupervisorTab =
  | 'overview'
  | 'students'
  | 'live-sessions'
  | 'tests'
  | 'live-monitoring'
  | 'skills'
  | 'reports';

export type LiveMonitoringSession = ClassroomSession;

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
  const { askConfirm, confirmDialog } = useConfirmDialog();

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
  const authorized = hasPersona(user, 'supervisor');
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
    loadedAt?:number;
    generation?:number;
  } | null>(null);
  const [classReload, setClassReload] = useState(0);
  const [transferPending, setTransferPending] = useState('');
  const [transferNotice, setTransferNotice] = useState<{
    schoolId: string;
    owner: string;
    failed: boolean;
    text: string;
  } | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const visibleContexts = scopeOwner === user?.id ? contexts : [];
  const currentSchool = visibleContexts.find((item) => item.schoolId === schoolId);
  // Fences async confirm dialogs: a user/school change while the move
  // dialog is open must write nothing (generation pattern, as in the
  // question bulk actions).
  const scopeGeneration = useRef(0);
  useLayoutEffect(() => {
    scopeGeneration.current += 1;
    return () => { scopeGeneration.current += 1; };
  }, [user?.id, schoolId]);
  const tabAllowed=(value:SupervisorTab)=>!currentSchool||(
    value==='tests'?currentSchool.modules.includes('SCHOOL_ASSESSMENTS'):
    value==='live-sessions'||value==='live-monitoring'?currentSchool.modules.includes('SMART_CLASSROOM'):true
  );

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
    if (!currentSchool || !user?.id || !['overview','students','tests','live-sessions','live-monitoring'].includes(tab) || !tabAllowed(tab)) return;
    if(classSnapshot?.schoolId===schoolId&&classSnapshot.owner===user.id&&classSnapshot.generation===classReload&&Date.now()-(classSnapshot.loadedAt??0)<60000)return;
    const owner=user.id;
    const ctrl=new AbortController();
    async function loadClasses(){
      const first=await organizationsClient.classes(schoolId,ctrl.signal);
      const rows=[...first.classes];
      for(let index=2;index<=first.pagination.totalPages;index++){
        const next=await organizationsClient.classes(schoolId,ctrl.signal,index);
        rows.push(...next.classes);
      }
      if(!ctrl.signal.aborted)setClassSnapshot({schoolId,owner,classes:rows,loadedAt:Date.now(),generation:classReload});
    }
    void loadClasses().catch(()=>{if(!ctrl.signal.aborted)setClassSnapshot({schoolId,owner,classes:[],failed:true,loadedAt:Date.now(),generation:classReload});});
    return()=>ctrl.abort();
  },[currentSchool,schoolId,tab,user?.id,classReload]);

  async function moveStudent(member: RosterMember, fromClassId: string, destination: SchoolClass) {
    if (!currentSchool || !user?.id || transferPending) return;
    const owner = user.id;
    const moveSchoolId = schoolId;
    const generationBeforeConfirm = scopeGeneration.current;
    if (!(await askConfirm({ title: 'نقل الطالب', description: `هل تريد نقل ${member.name} إلى ${destination.name}؟`, confirmLabel: 'نقل', variant: 'primary' }))) return;
    // Scope changed while the dialog was open: write nothing.
    if (scopeGeneration.current !== generationBeforeConfirm) return;
    setTransferPending(member.userId);
    setTransferNotice(null);
    try {
      const csrf = await getCsrfToken();
      if (scopeGeneration.current !== generationBeforeConfirm) return;
      await organizationsClient.supervisorMoveStudent(
        moveSchoolId,
        member.userId,
        { fromClassId, classId: destination.id },
        csrf,
      );
      if (scopeGeneration.current !== generationBeforeConfirm) return;
      setTransferNotice({
        schoolId: moveSchoolId,
        owner,
        failed: false,
        text: `تم نقل ${member.name} إلى ${destination.name}.`,
      });
      setPage(1);
      setRosterReload((previous) => previous + 1);
    } catch (error) {
      if (scopeGeneration.current !== generationBeforeConfirm) return;
      const stale = error instanceof OrganizationsApiError && [403, 409].includes(error.status);
      const text = stale ? error.message : 'تعذر نقل الطالب. حاول مرة أخرى.';
      setTransferNotice({ schoolId: moveSchoolId, owner, failed: true, text });
      if (stale) {
        setClassSnapshot(null);
        setClassReload((previous) => previous + 1);
        setPage(1);
        setRosterReload((previous) => previous + 1);
      }
    } finally {
      setTransferPending((current) => (current === member.userId ? '' : current));
    }
  }

  const {
    overviewReport,
    overviewBusy,
    overviewError,
    retryOverview,
  } = useSupervisorOverviewReport({
    schoolId: currentSchool?.schoolId || '',
    authorized,
    active: tab === 'overview',
  });

  useEffect(() => {
    setLiveMonitoringSessions([]);
    setLiveMonitoringSchoolId('');
    setLiveMonitoringLoaded(false);
    setLiveMonitoringError('');
    if (!schoolId || !authorized || tab !== 'live-monitoring' || !currentSchool?.modules.includes('SMART_CLASSROOM')) {
      setLiveMonitoringBusy(false);
      return;
    }
    let active = true;
    let timer:number|undefined;let inFlight=false;
    const controller = new AbortController();
    const fetchLive = async () => {
      if(!active||inFlight||document.visibilityState==='hidden')return;
      inFlight=true;
      setLiveMonitoringBusy(true);
      setLiveMonitoringError('');
      try {
        const data = await classroomClient.teacherSessions(schoolId,controller.signal);
        if (active && !controller.signal.aborted) {
          const rows = Array.isArray(data.sessions) ? data.sessions : [];
          setLiveMonitoringSessions(
            rows.filter((s) => s.status === 'live'),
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
        inFlight=false;
        if (active) {
          setLiveMonitoringBusy(false);
          if(document.visibilityState==='visible')timer=window.setTimeout(()=>void fetchLive(),15000);
        }
      }
    };
    const visibility=()=>{if(timer!==undefined)window.clearTimeout(timer);if(document.visibilityState==='visible')void fetchLive();};
    document.addEventListener('visibilitychange',visibility);
    void fetchLive();
    return () => {
      active = false;
      if(timer!==undefined)window.clearTimeout(timer);
      document.removeEventListener('visibilitychange',visibility);
      controller.abort();
    };
  }, [schoolId, authorized, tab, liveMonitoringReload,currentSchool]);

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
    tabAllowed,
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
    confirmDialog,
    overviewReport,
    overviewBusy,
    overviewError,
    retryOverview,
    liveMonitoringSessions: liveMonitoringSchoolId === schoolId ? liveMonitoringSessions : [],
    liveMonitoringLoaded: liveMonitoringSchoolId === schoolId && liveMonitoringLoaded,
    liveMonitoringBusy,
    liveMonitoringError,
    retryLiveMonitoring: () => setLiveMonitoringReload((previous) => previous + 1),
    selectedStudent,
    selectedStudentId,
    setSelectedStudentId,
    selectedStudentClassNames,
    scopedReportsHref,
  };
}
