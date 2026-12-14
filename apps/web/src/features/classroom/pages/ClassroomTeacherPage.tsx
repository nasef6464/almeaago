import {
  CheckCircle2,
  HelpCircle,
  Layers,
  Loader2,
  PenTool,
  Play,
  Search,
  Send,
  Square,
  UserCheck,
  Hand,
  ChevronLeft,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import {
  organizationsClient,
  type RosterMember,
  type TeacherWorkspace,
  type TeacherWorkspaceAssignment,
  type TeacherWorkspaceSchool,
} from '../../organizations/api/organizations-client';
import { classroomClient } from '../api/classroom-client';
import type {
  ClassroomAttendance,
  ClassroomAttendanceStatus,
  ClassroomCompetition,
  ClassroomLivePoll,
  ClassroomPresentation,
  ClassroomPublishedMode,
  ClassroomQuestionSummary,
  ClassroomReport,
  ClassroomSession,
  LivePollQuestion,
  WhiteboardElement,
  WhiteboardTheme,
} from '../api/classroom-types';
import { ClassroomJoinQR } from '../components/ClassroomJoinQR';
import { ClassroomPostSessionReport } from '../components/analytics/ClassroomPostSessionReport';
import { ClassroomChallengeController } from '../components/session/ClassroomChallengeController';
import { ClassroomLivePollModal } from '../components/session/ClassroomLivePollModal';
import { ClassroomPushQuestionsDrawer } from '../components/session/ClassroomPushQuestionsDrawer';
import { ClassroomRosterDrawer } from '../components/session/ClassroomRosterDrawer';
import { ClassroomSessionHeader } from '../components/session/ClassroomSessionHeader';
import { ClassroomTeacherMobileRemote } from '../components/session/ClassroomTeacherMobileRemote';
import { SmartWhiteboardCanvas } from '../components/whiteboard/SmartWhiteboardCanvas';
import { useClassroomLiveRefresh } from '../utils/useClassroomLiveRefresh';

type Scope = { school: TeacherWorkspaceSchool; assignment: TeacherWorkspaceAssignment };
const attendanceLabel: Record<ClassroomAttendanceStatus, string> = {
  present: 'حاضر',
  late: 'متأخر',
  absent: 'غائب',
  excused: 'بعذر',
};

export function ClassroomTeacherPage() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSchoolId = searchParams.get('schoolId') || '';
  const requestedAssignmentId = searchParams.get('assignmentId') || '';
  const requestedSessionId = searchParams.get('sessionId') || '';
  const [workspace, setWorkspace] = useState<TeacherWorkspace | null>(null);
  const [subjectNames, setSubjectNames] = useState<Record<string, string>>({});
  const [skillNames, setSkillNames] = useState<Record<string, string>>({});
  const [subjectSkills, setSubjectSkills] = useState<Array<{ id: string; subjectId: string; name: string }>>([]);
  const [skillId, setSkillId] = useState('');
  const [scope, setScope] = useState<Scope | null>(null);
  const [questions, setQuestions] = useState<ClassroomQuestionSummary[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [session, setSession] = useState<ClassroomSession | null>(null);
  const [pin, setPin] = useState('');
  const [presentation, setPresentation] = useState<ClassroomPresentation | null>(null);
  const [attendance, setAttendance] = useState<ClassroomAttendance | null>(null);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [competition, setCompetition] = useState<ClassroomCompetition | null>(null);
  const [challengeDuration, setChallengeDuration] = useState(60);
  const [clockTick, setClockTick] = useState(0);
  const [report, setReport] = useState<ClassroomReport | null>(null);
  const [mode, setMode] = useState<ClassroomPublishedMode>('single');
  const [busy, setBusy] = useState('load');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [whiteboardElements, setWhiteboardElements] = useState<WhiteboardElement[]>([]);
  const [whiteboardTheme, setWhiteboardTheme] = useState<WhiteboardTheme>('math_grid');
  const [showPollModal, setShowPollModal] = useState(false);
  const [activePoll, setActivePoll] = useState<ClassroomLivePoll | null>(null);
  const [raisedHands, setRaisedHands] = useState<string[]>([]);
  const [showRosterDrawer, setShowRosterDrawer] = useState(false);
  const [showPushDrawer, setShowPushDrawer] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const scopeEpoch = useRef(0);
  const activeLiveSessionRef = useRef('');
  activeLiveSessionRef.current = session?.status === 'live' ? session.id : '';
  const wbTimerRef = useRef<number | undefined>(undefined);
  const wbPendingRef = useRef(false);
  const wbInFlightRef = useRef(0);
  const wbDirtySeqRef = useRef(0);
  const loadedReportSessionIdRef = useRef('');

  const resetWhiteboardSync = useCallback(() => {
    if (wbTimerRef.current) {
      window.clearTimeout(wbTimerRef.current);
      wbTimerRef.current = undefined;
    }
    wbPendingRef.current = false;
    wbInFlightRef.current = 0;
    wbDirtySeqRef.current += 1;
  }, []);

  const loadWorkspace = useCallback(async () => {
    const epoch = ++scopeEpoch.current;
    resetWhiteboardSync();
    loadedReportSessionIdRef.current = '';
    // Clear the previous school before requesting fresh authorization from Go.
    setBusy('load');
    setError('');
    setScope(null);
    setSession(null);
    setQuestions([]);
    setRoster([]);
    setPresentation(null);
    setAttendance(null);
    setCompetition(null);
    setReport(null);
    setPin('');
    setActivePoll(null);
    setRaisedHands([]);
    setWhiteboardElements([]);
    setWhiteboardTheme('math_grid');
    try {
      const [w, t, sessions] = await Promise.all([
        organizationsClient.teacherWorkspace(),
        contentClient.taxonomyCore(),
        classroomClient.teacherSessions(),
      ]);
      if (epoch !== scopeEpoch.current) return;
      setWorkspace(w);
      setSubjectNames(Object.fromEntries(t.subjects.map((x) => [x.id, x.name])));
      void contentClient
        .taxonomyFull()
        .then((full) => {
          if (epoch === scopeEpoch.current) {
            setSkillNames(Object.fromEntries((full.skills || []).map((s) => [s.id, s.name])));
            setSubjectSkills((full.skills || []).map((s) => ({ id: s.id, subjectId: s.subjectId, name: s.name })));
          }
        })
        .catch(() => {});

      const school = requestedSchoolId
        ? w.schools.find((x) => x.schoolId === requestedSchoolId)
        : w.schools[0];
      const assignment = requestedAssignmentId
        ? school?.assignments.find((x) => x.assignmentId === requestedAssignmentId)
        : school?.assignments[0];
      if ((requestedSchoolId && !school) || (requestedAssignmentId && !assignment)) {
        setError('النطاق المحدد لم يعد ضمن تكليفاتك');
        return;
      }
      if (school && assignment) {
        setScope({ school, assignment });
        const scoped = sessions.sessions.filter(
          (x) =>
            x.schoolId === school.schoolId &&
            x.classId === assignment.classId &&
            x.subjectId === assignment.subjectId
        );
        const active = requestedSessionId
          ? scoped.find((x) => x.id === requestedSessionId)
          : scoped.find((x) => x.status === 'live') ||
            scoped.find((x) => x.status === 'draft' || x.status === 'scheduled');
        if (requestedSessionId && !active) {
          setScope(null);
          setError('الحصة المحددة غير متاحة ضمن هذا التكليف');
          return;
        }
        setSession(active || null);
      }
    } catch (e) {
      if (epoch === scopeEpoch.current) {
        setError(e instanceof Error ? e.message : 'تعذر تحميل مساحة الفصل الذكي');
      }
    } finally {
      if (epoch === scopeEpoch.current) setBusy('');
    }
  }, [requestedSchoolId, requestedAssignmentId, requestedSessionId]);

  useEffect(() => {
    if (!authLoading && user) void loadWorkspace();
  }, [authLoading, user, loadWorkspace]);

  useEffect(() => {
    if (!session?.id) return;
    setPin((current) => current || sessionStorage.getItem('almeaa:classroom:pin:' + session.id) || '');
  }, [session?.id]);

  const loadQuestions = useCallback(
    async (signal: AbortSignal) => {
      if (!scope) return;
      try {
        const result = await classroomClient.questions(
          {
            schoolId: scope.school.schoolId,
            classId: scope.assignment.classId,
            subjectId: scope.assignment.subjectId,
            search,
            skillId: skillId || undefined,
            limit: 30,
          },
          signal
        );
        if (!signal.aborted) setQuestions(result.items);
      } catch (e) {
        if (!signal.aborted) {
          setQuestions([]);
          setError(e instanceof Error ? e.message : 'تعذر تحميل أسئلة الحصة');
        }
      }
    },
    [scope, search, skillId]
  );

  useEffect(() => {
    setQuestions([]);
    if (!scope) return;
    const controller = new AbortController();
    void loadQuestions(controller.signal);
    return () => controller.abort();
  }, [scope, loadQuestions]);

  useEffect(() => {
    if (!scope) {
      setRoster([]);
      return;
    }
    const controller = new AbortController();
    organizationsClient
      .students(scope.school.schoolId, scope.assignment.classId, controller.signal)
      .then((x) => setRoster(x.members))
      .catch(() => {
        if (!controller.signal.aborted) setRoster([]);
      });
    return () => controller.abort();
  }, [scope?.school.schoolId, scope?.assignment.classId]);

  const refreshLive = useCallback(async () => {
    if (!session) return;
    const epoch = scopeEpoch.current;
    try {
      if (session.status === 'ended' || session.status === 'archived') {
        const x = await classroomClient.report(session.id);
        if (epoch === scopeEpoch.current) {
          loadedReportSessionIdRef.current = x.report.sessionId || session.id;
          setReport(x.report);
        }
        return;
      }
      if (session.status === 'live') {
        const sessionId = session.id;
        const wbSeq = wbDirtySeqRef.current;
        void classroomClient
          .getWhiteboard(sessionId)
          .then((wb) => {
            if (
              epoch !== scopeEpoch.current ||
              activeLiveSessionRef.current !== sessionId ||
              wbPendingRef.current ||
              wbInFlightRef.current > 0 ||
              wbSeq !== wbDirtySeqRef.current ||
              !wb?.whiteboard
            ) {
              return;
            }
            setWhiteboardElements((wb.whiteboard.elements || []) as WhiteboardElement[]);
            setWhiteboardTheme(wb.whiteboard.theme || 'math_grid');
          })
          .catch(() => {});
        void classroomClient
          .activePoll(sessionId)
          .then((pollRes) => {
            if (
              epoch !== scopeEpoch.current ||
              activeLiveSessionRef.current !== sessionId ||
              !pollRes
            ) {
              return;
            }
            setActivePoll(pollRes.poll);
          })
          .catch(() => {});
        void classroomClient
          .handRaises(sessionId)
          .then((handsRes) => {
            if (
              epoch !== scopeEpoch.current ||
              activeLiveSessionRef.current !== sessionId ||
              !handsRes
            ) {
              return;
            }
            setRaisedHands(handsRes.raisedHands || []);
          })
          .catch(() => {});

        const [p, a, k] = await Promise.all([
          classroomClient.presentation(sessionId),
          classroomClient.attendanceSnapshot(sessionId),
          classroomClient.competition(sessionId),
        ]);
        if (epoch !== scopeEpoch.current) return;
        setPresentation(p.presentation);
        setAttendance(a.attendance);
        setCompetition(k.competition);
        setSession((current) =>
          current?.id === sessionId
            ? {
                ...current,
                status: p.presentation.status,
                activeBatchId: p.presentation.activeBatchId,
                activeQuestionOrdinal: p.presentation.activeQuestionOrdinal,
              }
            : current
        );
      }
    } catch (e) {
      if (epoch === scopeEpoch.current) {
        setError(e instanceof Error ? e.message : 'تعذر تحديث الحالة الحية');
      }
    }
  }, [session?.id, session?.status]);

  const { requestRefresh, setSocketOpen } = useClassroomLiveRefresh(
    refreshLive,
    session?.status === 'live'
  );

  useEffect(() => {
    socketRef.current?.close();
    socketRef.current = null;
    if (!session) return;
    if (session.status === 'ended' || session.status === 'archived') {
      if (loadedReportSessionIdRef.current !== session.id) {
        void refreshLive();
      }
      return;
    }
    if (session.status !== 'live') return;
    let closed = false;
    let timer: number | undefined;
    const connect = () => {
      if (closed) return;
      try {
        const ws = classroomClient.websocket(session.id);
        socketRef.current = ws;
        ws.onmessage = () => requestRefresh();
        ws.onopen = () => setSocketOpen(true);
        ws.onclose = () => {
          setSocketOpen(false);
          if (!closed) timer = window.setTimeout(connect, 1500);
        };
        ws.onerror = () => ws.close();
      } catch {
        timer = window.setTimeout(connect, 2500);
      }
    };
    connect();
    void refreshLive();
    return () => {
      closed = true;
      if (timer) window.clearTimeout(timer);
      socketRef.current?.close();
      socketRef.current = null;
      setSocketOpen(false);
    };
  }, [session?.id, session?.status, refreshLive, requestRefresh, setSocketOpen]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick((x) => x + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (wbTimerRef.current) window.clearTimeout(wbTimerRef.current);
    };
  }, []);

  const activeQuestion = useMemo(
    () =>
      presentation?.questions.find((q) => q.ordinal === presentation.activeQuestionOrdinal) ||
      presentation?.questions[0] ||
      null,
    [presentation]
  );
  const activeAggregate = useMemo(
    () =>
      presentation?.aggregate.questions.find(
        (q) => q.ordinal === presentation.activeQuestionOrdinal
      ) || null,
    [presentation]
  );
  const rosterById = useMemo(() => new Map(roster.map((x) => [x.userId, x])), [roster]);
  const studentNamesMap = useMemo(
    () => Object.fromEntries(roster.map((x) => [x.userId, x.name])),
    [roster]
  );
  const challenge = presentation?.challenge || competition?.state || null;
  const challengeRemaining = useMemo(() => {
    void clockTick;
    if (!challenge?.timerEndsAt || challenge.expired) return 0;
    return Math.max(0, Math.ceil((Date.parse(challenge.timerEndsAt) - Date.now()) / 1000));
  }, [challenge?.timerEndsAt, challenge?.expired, clockTick]);

  const nextBatchQuestion = useMemo(() => {
    if (!presentation || presentation.questions.length <= 1 || activeQuestion == null) return null;
    const idx = presentation.questions.findIndex((q) => q.ordinal === activeQuestion.ordinal);
    if (idx >= 0 && idx + 1 < presentation.questions.length) {
      return presentation.questions[idx + 1];
    }
    return null;
  }, [presentation, activeQuestion]);

  function chooseScope(school: TeacherWorkspaceSchool, assignment: TeacherWorkspaceAssignment) {
    ++scopeEpoch.current;
    resetWhiteboardSync();
    loadedReportSessionIdRef.current = '';
    setScope({ school, assignment });
    setSelected([]);
    setSession(null);
    setPin('');
    setPresentation(null);
    setAttendance(null);
    setCompetition(null);
    setReport(null);
    setActivePoll(null);
    setRaisedHands([]);
    setWhiteboardElements([]);
    setWhiteboardTheme('math_grid');
    setShowWhiteboard(false);
    setShowPollModal(false);
    setShowRosterDrawer(false);
    setShowPushDrawer(false);
    setSearchParams(
      new URLSearchParams({ schoolId: school.schoolId, assignmentId: assignment.assignmentId })
    );
  }

  function toggle(id: string) {
    setSelected((rows) =>
      rows.includes(id) ? rows.filter((x) => x !== id) : rows.length >= 30 ? rows : [...rows, id]
    );
  }

  async function create() {
    if (!scope || selected.length === 0) return;
    setBusy('create');
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.create(
        {
          schoolId: scope.school.schoolId,
          classId: scope.assignment.classId,
          subjectId: scope.assignment.subjectId,
          questionIds: selected,
          day: '',
          period: null,
          publishedMode: mode,
        },
        csrf
      );
      setSession(out.session);
      setPin(out.pin);
      sessionStorage.setItem('almeaa:classroom:pin:' + out.session.id, out.pin);
      setNotice('تم إنشاء الحصة. PIN وQR جاهزان؛ الخادم وحده يتحقق من عضوية الطالب.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنشاء الحصة');
    } finally {
      setBusy('');
    }
  }

  async function start() {
    if (!session) return;
    setBusy('start');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.start(session.id, session.revision, csrf);
      setSession(out.session);
      setNotice(
        out.session.publishedMode === 'batch'
          ? 'الحصة مباشرة والدفعة الأولى ظاهرة عند الطلاب الآن.'
          : 'الحصة مباشرة الآن. يمكن للطلاب الانضمام بالرمز أو QR.'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر بدء الحصة');
    } finally {
      setBusy('');
    }
  }

  async function publish(ordinal = 0) {
    if (!session) return;
    setBusy('publish');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.publish(session.id, ordinal, csrf);
      setSession(out.session);
      await refreshLive();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر نشر السؤال');
    } finally {
      setBusy('');
    }
  }

  async function reveal() {
    if (!session || session.activeQuestionOrdinal === null) return;
    setBusy('reveal');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.reveal(session.id, session.activeQuestionOrdinal, csrf);
      await refreshLive();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إظهار الحل');
    } finally {
      setBusy('');
    }
  }

  async function changeAttendance(studentId: string, status: ClassroomAttendanceStatus) {
    if (!session) return;
    setBusy('attendance:' + studentId);
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.attendance(session.id, studentId, status, csrf);
      await refreshLive();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحديث الحضور');
    } finally {
      setBusy('');
    }
  }

  async function lowerStudentHand(studentId: string) {
    if (!session) return;
    setBusy('hand:' + studentId);
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.lowerHand(session.id, csrf, studentId);
      setRaisedHands((prev) => prev.filter((id) => id !== studentId));
      await refreshLive();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر خفض اليد');
    } finally {
      setBusy('');
    }
  }

  async function startChallenge() {
    if (!session?.activeBatchId) return;
    setBusy('challenge');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.configureCompetition(session.id, challengeDuration, csrf);
      setNotice('بدأ التحدي. المؤقت والخادم يحددان نافذة الإجابة دون نقاط سرعة.');
      await refreshLive();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر بدء التحدي');
    } finally {
      setBusy('');
    }
  }

  async function stopChallenge() {
    if (!session) return;
    setBusy('challenge');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.endCompetition(session.id, csrf);
      await refreshLive();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنهاء التحدي');
    } finally {
      setBusy('');
    }
  }

  async function endBatch() {
    if (!session?.activeBatchId) return;
    setBusy('batch');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.endBatch(session.id, session.activeBatchId, csrf);
      setSession((x) => (x ? { ...x, activeBatchId: '', activeQuestionOrdinal: null } : x));
      setPresentation(null);
      setCompetition(null);
      setNotice('تم إنهاء الدفعة. يمكنك اختيار أسئلة وإضافة الدفعة التالية.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنهاء الدفعة');
    } finally {
      setBusy('');
    }
  }

  async function appendBatch(batchLabel = 'دفعة جديدة') {
    if (!session || selected.length === 0) return;
    const ids = selected.slice(0, 20);
    setBusy('append');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.appendBatch(
        session.id,
        batchLabel.trim() || 'دفعة جديدة',
        ids,
        csrf
      );
      setSelected([]);
      setShowPushDrawer(false);
      setNotice(
        out.batch.questions[0]?.publishedAt
          ? 'نُشرت الدفعة عند الطلاب فورًا، والأسئلة السابقة باقية عندهم.'
          : 'تمت إضافة الدفعة.'
      );
      await refreshLive();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إضافة الدفعة');
    } finally {
      setBusy('');
    }
  }

  const handleWhiteboardSync = useCallback(
    (nextElements: WhiteboardElement[], nextTheme: WhiteboardTheme) => {
      if (!session || session.status !== 'live') return;
      const targetSessionId = session.id;
      const saveEpoch = scopeEpoch.current;
      wbDirtySeqRef.current += 1;
      wbPendingRef.current = true;
      setWhiteboardElements(nextElements);
      setWhiteboardTheme(nextTheme);
      if (wbTimerRef.current) window.clearTimeout(wbTimerRef.current);
      wbTimerRef.current = window.setTimeout(async () => {
        wbTimerRef.current = undefined;
        wbPendingRef.current = false;
        if (saveEpoch !== scopeEpoch.current || activeLiveSessionRef.current !== targetSessionId) {
          return;
        }
        wbInFlightRef.current += 1;
        try {
          const csrf = await getCsrfToken();
          if (saveEpoch !== scopeEpoch.current || activeLiveSessionRef.current !== targetSessionId) {
            return;
          }
          await classroomClient.saveWhiteboard(
            targetSessionId,
            { theme: nextTheme, elements: nextElements },
            csrf
          );
        } catch {
          // Keep local drawing state even if transient sync fails
        } finally {
          if (saveEpoch === scopeEpoch.current) {
            wbInFlightRef.current = Math.max(0, wbInFlightRef.current - 1);
          }
        }
      }, 250);
    },
    [session, getCsrfToken]
  );

  async function launchPoll(poll: LivePollQuestion) {
    if (!session) return;
    setBusy('poll');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.createPoll(
        session.id,
        {
          type: poll.type,
          prompt: poll.prompt,
          options: poll.options,
          correctOptionIndex: poll.correctOptionIndex ?? null,
          timeLimitSeconds: poll.timeLimitSeconds,
        },
        csrf
      );
      setActivePoll(out.poll);
      setNotice(`تم إطلاق التصويت السريع: ${out.poll.prompt}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إطلاق التصويت السريع');
    } finally {
      setBusy('');
    }
  }

  async function closeActivePoll() {
    if (!session || !activePoll) return;
    setBusy('poll-close');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.closePoll(session.id, activePoll.id, csrf);
      setActivePoll(null);
      setNotice('تم إغلاق التصويت السريع.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إغلاق التصويت السريع');
    } finally {
      setBusy('');
    }
  }

  async function endSession() {
    if (!session) return;
    setBusy('end');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.end(session.id, csrf);
      resetWhiteboardSync();
      loadedReportSessionIdRef.current = out.report.sessionId || session.id;
      setReport(out.report);
      setSession((x) =>
        x ? { ...x, status: 'ended', activeBatchId: '', activeQuestionOrdinal: null } : x
      );
      setPresentation(null);
      setCompetition(null);
      setActivePoll(null);
      setShowWhiteboard(false);
      setNotice('انتهت الحصة وحُفظ التقرير النهائي غير القابل للتعديل.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنهاء الحصة');
    } finally {
      setBusy('');
    }
  }

  if (authLoading || busy === 'load')
    return (
      <main dir="rtl" className="p-10 text-center font-black">
        <Loader2 className="mx-auto mb-2 animate-spin" />
        جاري تحميل الفصل الذكي...
      </main>
    );
  if (!user || (!user.roles.includes('teacher') && !user.roles.includes('admin')))
    return (
      <main dir="rtl" className="p-10 text-center font-black text-rose-700">
        الفصل الذكي متاح للمعلم المخول.
      </main>
    );
  if (workspace && !workspace.personas.schoolTeacher && !user.roles.includes('admin'))
    return (
      <main dir="rtl" className="p-10 text-center font-black text-amber-700">
        لا توجد مهمة تدريس مدرسية فعالة لهذا الحساب.
      </main>
    );

  return (
    <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 px-3 py-5 pb-24 sm:px-6 lg:pb-6">
      <div className="mx-auto max-w-7xl space-y-4">
        <ClassroomSessionHeader
          session={session}
          pin={pin}
          schoolName={scope?.school.schoolName}
          className={scope?.assignment.className}
          subjectName={scope ? subjectNames[scope.assignment.subjectId] || scope.assignment.subjectId : undefined}
          joinedCount={presentation?.aggregate.joinedCount ?? attendance?.joined ?? 0}
          expectedCount={scope?.assignment.studentCount ?? attendance?.expected ?? 0}
          onRefresh={() => void loadWorkspace()}
          busy={busy === 'load'}
        />

        {error ? (
          <div role="alert" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">
            {error}
          </div>
        ) : null}
        {notice ? (
          <div className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">{notice}</div>
        ) : null}

        <section className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <aside className="space-y-4">
            <div className="rounded-3xl border bg-white p-4 shadow-sm">
              <h2 className="font-black">نطاق التدريس</h2>
              <div className="mt-3 space-y-2">
                {workspace?.schools.flatMap((s) =>
                  s.assignments.map((a) => (
                    <button
                      key={a.assignmentId}
                      type="button"
                      onClick={() => chooseScope(s, a)}
                      className={
                        'w-full rounded-2xl border p-3 text-right ' +
                        (scope?.assignment.assignmentId === a.assignmentId
                          ? 'border-indigo-500 bg-indigo-50'
                          : 'bg-white')
                      }
                    >
                      <div className="font-black">
                        {s.schoolName} · {a.className}
                      </div>
                      <div className="mt-1 text-xs font-bold text-gray-500">
                        {subjectNames[a.subjectId] || a.subjectId} · {a.studentCount} طالب
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>

            {session ? (
              <div className="rounded-3xl border bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <h2 className="font-black">الحصة الحالية</h2>
                  <span className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-black text-cyan-800">
                    {session.status}
                  </span>
                </div>
                {pin ? (
                  <div className="mt-4 grid place-items-center gap-3 rounded-2xl bg-slate-950 p-4 text-center text-white">
                    <ClassroomJoinQR pin={pin} size={132} />
                    <div>
                      <div className="text-xs font-bold text-slate-400">PIN بديل للـQR</div>
                      <div className="mt-1 text-4xl font-black tracking-[.25em]" dir="ltr">
                        {pin}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">
                    PIN لا يُخزن كنص صريح على الخادم؛ عند استعادة جلسة قديمة يبقى الانضمام من رابط/رمز محفوظ لدى المعلم فقط.
                  </div>
                )}

                <div className="mt-3 grid gap-2">
                  {session.status === 'draft' ? (
                    <button
                      type="button"
                      onClick={() => void start()}
                      disabled={busy !== ''}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 font-black text-white"
                    >
                      <Play size={17} />
                      بدء الحصة
                    </button>
                  ) : null}

                  {session.status === 'live' && session.activeQuestionOrdinal === null ? (
                    <button
                      type="button"
                      onClick={() => void publish(0)}
                      disabled={busy !== ''}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 font-black text-white"
                    >
                      <Send size={17} />
                      نشر السؤال الأول
                    </button>
                  ) : null}

                  {session.status === 'live' && session.activeQuestionOrdinal !== null ? (
                    <button
                      type="button"
                      onClick={() => void reveal()}
                      disabled={busy !== '' || Boolean(activeQuestion?.revealed)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 font-black text-white disabled:opacity-40"
                    >
                      <CheckCircle2 size={17} />
                      إظهار الحل
                    </button>
                  ) : null}

                  {session.status === 'live' && session.activeBatchId ? (
                    <button
                      type="button"
                      onClick={() => void endBatch()}
                      disabled={busy !== ''}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 font-black"
                    >
                      <Square size={16} />
                      إنهاء الدفعة
                    </button>
                  ) : null}

                  {session.status === 'live' ? (
                    <button
                      type="button"
                      onClick={() => setShowPushDrawer(true)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 font-black text-slate-800"
                    >
                      <Layers size={16} />
                      إرسال دفعة أسئلة
                    </button>
                  ) : null}

                  {session.status === 'live' ? (
                    <button
                      type="button"
                      onClick={() => setShowWhiteboard((v) => !v)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 font-black text-indigo-800"
                    >
                      <PenTool size={16} />
                      {showWhiteboard ? 'إخفاء السبورة الذكية' : 'فتح السبورة الذكية'}
                    </button>
                  ) : null}

                  {session.status === 'live' ? (
                    <button
                      type="button"
                      onClick={() => setShowPollModal(true)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 font-black text-amber-800"
                    >
                      <HelpCircle size={16} />
                      تصويت سريع
                    </button>
                  ) : null}

                  {session.status === 'live' ? (
                    <button
                      type="button"
                      onClick={() => void endSession()}
                      disabled={busy !== ''}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 font-black text-white"
                    >
                      <Square size={16} />
                      إنهاء الحصة وحفظ التقرير
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </aside>

          <div className="space-y-4">
            {session?.status === 'live' && activeQuestion ? (
              <section className="rounded-3xl border bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-black text-indigo-600">
                      السؤال المباشر #{activeQuestion.ordinal + 1}
                    </div>
                    <h2 className="mt-2 text-xl font-black">
                      {activeQuestion.text || 'سؤال بصري'}
                    </h2>
                  </div>
                  <div className="rounded-2xl bg-slate-50 px-4 py-3 text-center">
                    <div className="text-2xl font-black">
                      {activeAggregate?.responseCount || 0}
                    </div>
                    <div className="text-xs font-bold text-gray-500">
                      إجابة · {presentation?.aggregate.joinedCount || 0} منضم
                    </div>
                  </div>
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {activeQuestion.options.map((o) => (
                    <div
                      key={o.index}
                      className={
                        'rounded-2xl border p-3 font-bold ' +
                        (activeQuestion.revealed && activeQuestion.correctOptionIndex === o.index
                          ? 'border-emerald-500 bg-emerald-50'
                          : 'bg-white')
                      }
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span>{o.text || 'الخيار ' + (o.index + 1)}</span>
                        <span className="rounded-full bg-gray-100 px-2 py-1 text-xs">
                          {activeAggregate?.distribution[String(o.index)] || 0}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                {activeQuestion.revealed && activeQuestion.explanation ? (
                  <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm font-bold leading-7 text-emerald-800">
                    {activeQuestion.explanation}
                  </div>
                ) : null}
              </section>
            ) : null}

            {session?.status === 'live' && attendance ? (
              <section
                data-testid="classroom-attendance"
                className="rounded-3xl border bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <UserCheck className="text-emerald-600" size={19} />
                      <h2 className="text-lg font-black">الحضور الذكي</h2>
                    </div>
                    <p className="mt-1 text-xs font-bold text-gray-500">
                      الانضمام قبل أول نشر = حاضر؛ بعد أول نشر = متأخر. يمكن للمعلم تصحيح الحالة، حتى لطالب لم ينضم بعد.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                    <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700">
                      حاضر {attendance.present}
                    </span>
                    <span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-700">
                      متأخر {attendance.late}
                    </span>
                    <span className="rounded-full bg-rose-50 px-3 py-1.5 text-rose-700">
                      غائب {attendance.absent}
                    </span>
                    <span className="rounded-full bg-sky-50 px-3 py-1.5 text-sky-700">
                      بعذر {attendance.excused}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRosterDrawer(true)}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-100"
                    >
                      إدارة الكشف {raisedHands.length > 0 ? `(✋ ${raisedHands.length})` : ''}
                    </button>
                  </div>
                </div>

                {raisedHands.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs font-black text-amber-900">
                    <Hand size={15} className="animate-bounce" />
                    <span>طلبات مشاركة ({raisedHands.length}):</span>
                    {raisedHands.map((studentId) => (
                      <button
                        key={studentId}
                        type="button"
                        onClick={() => void lowerStudentHand(studentId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100"
                      >
                        {rosterById.get(studentId)?.name || studentId}
                        <span>✕</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {attendance.rows.map((row) => {
                    const student = rosterById.get(row.studentId);
                    return (
                      <div
                        key={row.studentId}
                        className="flex items-center justify-between gap-3 rounded-2xl border p-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-black">
                            {student?.name || row.studentId}
                          </div>
                          <div className="mt-1 text-[11px] font-bold text-gray-400">
                            {row.joinedAt
                              ? 'انضم ' +
                                new Date(row.joinedAt).toLocaleTimeString('ar-SA', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : 'لم ينضم'}
                            {row.joinedMethod ? ' · ' + row.joinedMethod : ''}
                          </div>
                        </div>
                        <select
                          aria-label={'حضور ' + (student?.name || row.studentId)}
                          value={row.attendanceStatus}
                          disabled={busy === 'attendance:' + row.studentId}
                          onChange={(e) =>
                            void changeAttendance(
                              row.studentId,
                              e.target.value as ClassroomAttendanceStatus
                            )
                          }
                          className="rounded-xl border p-2 text-xs font-black"
                        >
                          {Object.entries(attendanceLabel).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {session?.status === 'live' && session.activeBatchId ? (
              <ClassroomChallengeController
                challenge={challenge}
                competition={competition}
                remainingSeconds={challengeRemaining}
                durationSeconds={challengeDuration}
                onDurationChange={setChallengeDuration}
                onStartChallenge={() => void startChallenge()}
                onStopChallenge={() => void stopChallenge()}
                studentNames={studentNamesMap}
                busy={busy !== ''}
              />
            ) : null}

            {session?.status === 'live' && showWhiteboard ? (
              <section
                data-testid="classroom-whiteboard"
                className="rounded-3xl border bg-white p-4 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-black">السبورة الذكية التفاعلية</h2>
                  <button
                    type="button"
                    onClick={() => setShowWhiteboard(false)}
                    className="rounded-lg border px-3 py-1 text-xs font-bold"
                  >
                    إغلاق
                  </button>
                </div>
                <SmartWhiteboardCanvas
                  sessionId={session.id}
                  initialElements={whiteboardElements}
                  initialTheme={whiteboardTheme}
                  onSyncState={handleWhiteboardSync}
                />
              </section>
            ) : null}

            {session?.status === 'live' && activePoll ? (
              <section
                data-testid="classroom-live-poll"
                className="rounded-3xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-black text-amber-900">التصويت السريع المباشر</h2>
                    <div className="text-[11px] font-bold text-amber-700">
                      إجمالي الأصوات: {activePoll.totalVotes || 0}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy === 'poll-close'}
                    onClick={() => void closeActivePoll()}
                    className="rounded-lg border bg-white px-2.5 py-1 text-xs font-bold disabled:opacity-50"
                  >
                    إغلاق التصويت
                  </button>
                </div>
                <p className="text-sm font-bold text-slate-900">{activePoll.prompt}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {activePoll.options.map((opt, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-xl border bg-white px-3 py-2 text-xs font-bold"
                    >
                      <span>{opt}</span>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-900">
                        {activePoll.counts?.[String(idx)] || 0}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {report ? (
              <ClassroomPostSessionReport
                report={report}
                schoolName={scope?.school.schoolName}
                className={scope?.assignment.className}
                subjectName={
                  scope
                    ? subjectNames[scope.assignment.subjectId] || scope.assignment.subjectId
                    : undefined
                }
                roster={roster}
                skillNames={skillNames}
                onBackToDashboard={() => {
                  loadedReportSessionIdRef.current = '';
                  setSession(null);
                  setReport(null);
                  void loadWorkspace();
                }}
              />
            ) : null}

            {scope &&
            (!session ||
              session.status === 'draft' ||
              (session.status === 'live' && !session.activeBatchId)) ? (
              <section className="rounded-3xl border bg-white p-5 shadow-sm">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h2 className="text-lg font-black">
                      {session?.status === 'live' ? 'أسئلة الدفعة التالية' : 'بناء الحصة'}
                    </h2>
                    <p className="mt-1 text-xs font-bold text-gray-500">
                      اختر حتى 30 سؤالًا معتمدًا من المادة المعيّنة.
                    </p>
                  </div>
                  <select
                    aria-label="تصفية أسئلة الحصة حسب المهارة"
                    value={skillId}
                    onChange={(e) => setSkillId(e.target.value)}
                    className="w-full rounded-xl border p-2.5 font-bold sm:w-64"
                  >
                    <option value="">كل المهارات</option>
                    {subjectSkills
                      .filter((s) => s.subjectId === scope.assignment.subjectId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                  <div className="relative w-full sm:w-80">
                    <Search className="absolute right-3 top-3 text-gray-400" size={17} />
                    <input
                      aria-label="بحث أسئلة الفصل الذكي"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full rounded-xl border py-2.5 pl-3 pr-9"
                      placeholder="بحث في السؤال أو الكود"
                    />
                  </div>
                </div>
                <div className="mt-4 max-h-[430px] space-y-2 overflow-auto">
                  {questions.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => toggle(q.id)}
                      className={
                        'w-full rounded-2xl border p-3 text-right ' +
                        (selected.includes(q.id) ? 'border-indigo-500 bg-indigo-50' : 'bg-white')
                      }
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="font-bold leading-7">{q.text || 'سؤال بصري'}</div>
                        <span className="shrink-0 rounded-full bg-gray-100 px-2 py-1 text-[11px] font-black">
                          v{q.version}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-gray-400">
                        <span>
                          {q.questionType} · {q.difficulty || '—'}
                        </span>
                        {(q.skills || []).map((skill) => (
                          <span
                            key={skill.id}
                            className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700"
                          >
                            {skill.name}
                          </span>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-black text-gray-500">
                    تم اختيار {selected.length}
                  </span>
                  {!session ? (
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="نمط نشر الفصل الذكي"
                        value={mode}
                        onChange={(e) => setMode(e.target.value as ClassroomPublishedMode)}
                        className="rounded-xl border p-2.5 font-bold"
                      >
                        <option value="single">سؤال واحد</option>
                        <option value="batch">دفعة كاملة</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void create()}
                        disabled={!selected.length || busy !== ''}
                        className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 font-black text-white disabled:opacity-40"
                      >
                        <ChevronLeft size={17} />
                        إنشاء الحصة
                      </button>
                    </div>
                  ) : session.status === 'live' ? (
                    <button
                      type="button"
                      onClick={() => void appendBatch()}
                      disabled={!selected.length || busy !== ''}
                      className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 font-black text-white disabled:opacity-40"
                    >
                      <Send size={17} />
                      إضافة ونشر الدفعة
                    </button>
                  ) : null}
                </div>
              </section>
            ) : null}
          </div>
        </section>

        <ClassroomLivePollModal
          isOpen={showPollModal}
          onClose={() => setShowPollModal(false)}
          onLaunchPoll={(poll) => void launchPoll(poll)}
          busy={busy === 'poll'}
        />

        <ClassroomRosterDrawer
          isOpen={showRosterDrawer}
          onClose={() => setShowRosterDrawer(false)}
          attendance={attendance}
          roster={roster}
          onChangeStatus={(studentId, status) => void changeAttendance(studentId, status)}
          raisedHands={raisedHands}
          onLowerHand={(studentId) => void lowerStudentHand(studentId)}
          busyStudentId={busy.startsWith('attendance:') ? busy.slice('attendance:'.length) : undefined}
        />

        <ClassroomPushQuestionsDrawer
          isOpen={showPushDrawer}
          onClose={() => setShowPushDrawer(false)}
          availableQuestions={questions}
          selectedIds={selected}
          onToggleQuestion={toggle}
          onSelectCount={(count) =>
            setSelected(questions.slice(0, Math.min(20, count)).map((q) => q.id))
          }
          onClearSelection={() => setSelected([])}
          onSubmitBatch={(label) => void appendBatch(label)}
          skillId={skillId}
          skillOptions={subjectSkills.filter((s) => s.subjectId === scope?.assignment.subjectId)}
          onSkillChange={setSkillId}
          busy={busy === 'append' || busy === 'publish'}
        />

        <ClassroomTeacherMobileRemote
          currentOrdinal={session?.activeQuestionOrdinal ?? activeQuestion?.ordinal}
          totalQuestions={presentation?.questions.length || 1}
          responseCount={activeAggregate?.responseCount || 0}
          expectedCount={
            presentation?.aggregate.joinedCount || scope?.assignment.studentCount || 0
          }
          isRevealed={Boolean(activeQuestion?.revealed)}
          onToggleReveal={() => {
            if (!activeQuestion?.revealed) void reveal();
          }}
          onNextQuestion={nextBatchQuestion ? () => void publish(nextBatchQuestion.ordinal) : undefined}
          hasActiveBatch={Boolean(session?.activeBatchId)}
          isEndingBatch={busy === 'batch'}
          onEndBatch={() => void endBatch()}
          onOpenPushDrawer={() => setShowPushDrawer(true)}
          onOpenRosterDrawer={() => setShowRosterDrawer(true)}
          isSessionActive={session?.status === 'live'}
        />
      </div>
    </main>
  );
}
