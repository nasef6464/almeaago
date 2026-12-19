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
} from '../api/classroom-types';
import { useClassroomWhiteboardSync } from './useClassroomWhiteboardSync';

export type ClassroomTeacherScope = {
  school: TeacherWorkspaceSchool;
  assignment: TeacherWorkspaceAssignment;
};

export function useClassroomTeacherSession() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSchoolId = searchParams.get('schoolId') || '';
  const requestedAssignmentId = searchParams.get('assignmentId') || '';
  const requestedSessionId = searchParams.get('sessionId') || '';

  const [workspace, setWorkspace] = useState<TeacherWorkspace | null>(null);
  const [subjectNames, setSubjectNames] = useState<Record<string, string>>({});
  const [skillNames, setSkillNames] = useState<Record<string, string>>({});
  const [scope, setScope] = useState<ClassroomTeacherScope | null>(null);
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
  const [showPollModal, setShowPollModal] = useState(false);
  const [activePoll, setActivePoll] = useState<ClassroomLivePoll | null>(null);
  const [raisedHands, setRaisedHands] = useState<string[]>([]);
  const [showRosterDrawer, setShowRosterDrawer] = useState(false);
  const [showPushDrawer, setShowPushDrawer] = useState(false);

  const socketRef = useRef<WebSocket | null>(null);
  const scopeEpoch = useRef(0);
  const activeLiveSessionRef = useRef('');
  activeLiveSessionRef.current = session?.status === 'live' ? session.id : '';
  const loadedReportSessionIdRef = useRef('');

  const {
    showWhiteboard,
    setShowWhiteboard,
    whiteboardElements,
    whiteboardTheme,
    resetWhiteboardSync,
    resetWhiteboardState,
    getWbDirtySeq,
    applyRemoteWhiteboard,
    handleWhiteboardSync,
  } = useClassroomWhiteboardSync({
    session,
    scopeEpoch,
    activeLiveSessionRef,
    getCsrfToken,
  });

  const loadWorkspace = useCallback(async () => {
    const epoch = ++scopeEpoch.current;
    resetWhiteboardSync();
    loadedReportSessionIdRef.current = '';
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
    resetWhiteboardState();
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
            x.subjectId === assignment.subjectId,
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
  }, [requestedSchoolId, requestedAssignmentId, requestedSessionId, resetWhiteboardSync, resetWhiteboardState]);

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
            limit: 30,
          },
          signal,
        );
        if (!signal.aborted) setQuestions(result.items);
      } catch (e) {
        if (!signal.aborted) {
          setQuestions([]);
          setError(e instanceof Error ? e.message : 'تعذر تحميل أسئلة الحصة');
        }
      }
    },
    [scope, search],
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
        const wbSeq = getWbDirtySeq();
        void classroomClient
          .getWhiteboard(sessionId)
          .then((wb) => {
            if (!wb?.whiteboard) return;
            applyRemoteWhiteboard(
              epoch,
              sessionId,
              wbSeq,
              (wb.whiteboard.elements || []) as WhiteboardElement[],
              wb.whiteboard.theme || 'math_grid',
            );
          })
          .catch(() => {});
        void classroomClient
          .activePoll(sessionId)
          .then((pollRes) => {
            if (epoch !== scopeEpoch.current || activeLiveSessionRef.current !== sessionId || !pollRes) {
              return;
            }
            setActivePoll(pollRes.poll);
          })
          .catch(() => {});
        void classroomClient
          .handRaises(sessionId)
          .then((handsRes) => {
            if (epoch !== scopeEpoch.current || activeLiveSessionRef.current !== sessionId || !handsRes) {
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
            : current,
        );
      }
    } catch (e) {
      if (epoch === scopeEpoch.current) {
        setError(e instanceof Error ? e.message : 'تعذر تحديث الحالة الحية');
      }
    }
  }, [applyRemoteWhiteboard, getWbDirtySeq, session?.id, session?.status]);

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
        ws.onmessage = () => void refreshLive();
        ws.onopen = () => void refreshLive();
        ws.onclose = () => {
          if (!closed) timer = window.setTimeout(connect, 1500);
        };
        ws.onerror = () => ws.close();
      } catch {
        timer = window.setTimeout(connect, 2500);
      }
    };
    connect();
    void refreshLive();
    const poll = window.setInterval(() => void refreshLive(), 5000);
    return () => {
      closed = true;
      if (timer) window.clearTimeout(timer);
      window.clearInterval(poll);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [session?.id, session?.status, refreshLive]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick((x) => x + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeQuestion = useMemo(
    () =>
      presentation?.questions.find((q) => q.ordinal === presentation.activeQuestionOrdinal) ||
      presentation?.questions[0] ||
      null,
    [presentation],
  );
  const activeAggregate = useMemo(
    () =>
      presentation?.aggregate.questions.find(
        (q) => q.ordinal === presentation.activeQuestionOrdinal,
      ) || null,
    [presentation],
  );
  const rosterById = useMemo(() => new Map(roster.map((x) => [x.userId, x])), [roster]);
  const studentNamesMap = useMemo(
    () => Object.fromEntries(roster.map((x) => [x.userId, x.name])),
    [roster],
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
    resetWhiteboardState();
    setShowWhiteboard(false);
    setShowPollModal(false);
    setShowRosterDrawer(false);
    setShowPushDrawer(false);
    setSearchParams(
      new URLSearchParams({ schoolId: school.schoolId, assignmentId: assignment.assignmentId }),
    );
  }

  function toggle(id: string) {
    setSelected((rows) =>
      rows.includes(id) ? rows.filter((x) => x !== id) : rows.length >= 30 ? rows : [...rows, id],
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
        csrf,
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
      setNotice('الحصة مباشرة الآن. يمكن للطلاب الانضمام بالرمز أو QR.');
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
        csrf,
      );
      setSelected([]);
      setShowPushDrawer(false);
      setNotice('تمت إضافة الدفعة.');
      if (out.batch.questions[0]) await publish(out.batch.questions[0].ordinal);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إضافة الدفعة');
    } finally {
      setBusy('');
    }
  }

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
        csrf,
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
        x ? { ...x, status: 'ended', activeBatchId: '', activeQuestionOrdinal: null } : x,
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

  function backToDashboard() {
    loadedReportSessionIdRef.current = '';
    setSession(null);
    setReport(null);
    void loadWorkspace();
  }

  return {
    user,
    authLoading,
    workspace,
    subjectNames,
    skillNames,
    scope,
    questions,
    selected,
    setSelected,
    search,
    setSearch,
    session,
    pin,
    presentation,
    attendance,
    roster,
    competition,
    challengeDuration,
    setChallengeDuration,
    report,
    mode,
    setMode,
    busy,
    error,
    notice,
    showWhiteboard,
    setShowWhiteboard,
    whiteboardElements,
    whiteboardTheme,
    showPollModal,
    setShowPollModal,
    activePoll,
    raisedHands,
    showRosterDrawer,
    setShowRosterDrawer,
    showPushDrawer,
    setShowPushDrawer,
    activeQuestion,
    activeAggregate,
    rosterById,
    studentNamesMap,
    challenge,
    challengeRemaining,
    nextBatchQuestion,
    loadWorkspace,
    chooseScope,
    toggle,
    create,
    start,
    publish,
    reveal,
    changeAttendance,
    lowerStudentHand,
    startChallenge,
    stopChallenge,
    endBatch,
    appendBatch,
    handleWhiteboardSync,
    launchPoll,
    closeActivePoll,
    endSession,
    backToDashboard,
  };
}
