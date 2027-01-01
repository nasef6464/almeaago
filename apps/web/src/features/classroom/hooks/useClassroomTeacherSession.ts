import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import type { ClassroomReport, ClassroomSession } from '../api/classroom-types';
import { useClassroomTeacherLive } from './useClassroomTeacherLive';
import { useClassroomTeacherLiveActions } from './useClassroomTeacherLiveActions';
import { useClassroomTeacherSessionActions } from './useClassroomTeacherSessionActions';
import { useClassroomTeacherWorkspace } from './useClassroomTeacherWorkspace';
import { useClassroomWhiteboardSync } from './useClassroomWhiteboardSync';

export type { ClassroomTeacherScope } from './classroomTeacherTypes';

/**
 * Composition root for the classroom teacher page. State and behaviour are split
 * across focused hooks and this function keeps the exact same return contract
 * the page has always consumed:
 * - useClassroomTeacherWorkspace: workspace/scope, question picker, loads
 * - useClassroomTeacherLive: live snapshot state + websocket channel/scheduling
 * - useClassroomTeacherSessionActions: create/start/publish/reveal/batch/end
 * - useClassroomTeacherLiveActions: attendance/hands/challenge/polls
 */
export function useClassroomTeacherSession() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSchoolId = searchParams.get('schoolId') || '';
  const requestedAssignmentId = searchParams.get('assignmentId') || '';
  const requestedSessionId = searchParams.get('sessionId') || '';

  const [session, setSession] = useState<ClassroomSession | null>(null);
  const [pin, setPin] = useState('');
  const [report, setReport] = useState<ClassroomReport | null>(null);
  const [busy, setBusy] = useState('load');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showPollModal, setShowPollModal] = useState(false);
  const [showRosterDrawer, setShowRosterDrawer] = useState(false);
  const [showPushDrawer, setShowPushDrawer] = useState(false);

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
    whiteboardSyncError,
    retryWhiteboardSync,
  } = useClassroomWhiteboardSync({ session, scopeEpoch, activeLiveSessionRef, getCsrfToken });

  const {
    presentation,
    attendance,
    competition,
    activePoll,
    raisedHands,
    clockTick,
    setPresentation,
    setCompetition,
    setActivePoll,
    setRaisedHands,
    refreshLive,
    resetLiveState,
  } = useClassroomTeacherLive({
    session,
    setSession,
    scopeEpoch,
    loadedReportSessionIdRef,
    setReport,
    setError,
    getWbDirtySeq,
    applyRemoteWhiteboard,
  });

  const {
    workspace,
    subjectNames,
    skillNames,
    scope,
    questions,
    selected,
    setSelected,
    search,
    setSearch,
    skillId,
    setSkillId,
    subjectSkills,
    loadWorkspace,
    chooseScope,
    toggle,
  } = useClassroomTeacherWorkspace({
    requestedSchoolId,
    requestedAssignmentId,
    requestedSessionId,
    scopeEpoch,
    loadedReportSessionIdRef,
    resetWhiteboardSync,
    resetWhiteboardState,
    resetLiveState,
    setSession,
    setPin,
    setReport,
    setBusy,
    setError,
    setShowWhiteboard,
    setShowPollModal,
    setShowRosterDrawer,
    setShowPushDrawer,
    setSearchParams,
  });

  const { mode, setMode, create, start, publish, reveal, endBatch, appendBatch, endSession } =
    useClassroomTeacherSessionActions({
      scope,
      selected,
      session,
      getCsrfToken,
      refreshLive,
      resetWhiteboardSync,
      loadedReportSessionIdRef,
      setSession,
      setPin,
      setSelected,
      setShowPushDrawer,
      setShowWhiteboard,
      setBusy,
      setError,
      setNotice,
      setReport,
      setPresentation,
      setCompetition,
      setActivePoll,
    });

  const {
    challengeDuration,
    setChallengeDuration,
    changeAttendance,
    lowerStudentHand,
    startChallenge,
    stopChallenge,
    launchPoll,
    closeActivePoll,
  } = useClassroomTeacherLiveActions({
    session,
    activePoll,
    getCsrfToken,
    refreshLive,
    setBusy,
    setError,
    setNotice,
    setActivePoll,
    setRaisedHands,
  });

  useEffect(() => {
    if (!authLoading && user) void loadWorkspace();
  }, [authLoading, user, loadWorkspace]);

  useEffect(() => {
    if (!session?.id) return;
    setPin((current) => current || sessionStorage.getItem('almeaa:classroom:pin:' + session.id) || '');
  }, [session?.id]);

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
  const currentAttendance=attendance?.sessionId===session?.id?attendance:null;
  const studentNamesMap = useMemo(() => Object.fromEntries(
    (currentAttendance?.rows??[]).filter(row=>row.studentName?.trim()).map(row=>[row.studentId,row.studentName!])
  ),[currentAttendance]);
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
    skillId,
    setSkillId,
    subjectSkills,
    session,
    pin,
    presentation,
    attendance:currentAttendance,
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
    whiteboardSyncError,
    retryWhiteboardSync,
    launchPoll,
    closeActivePoll,
    endSession,
    backToDashboard,
  };
}
