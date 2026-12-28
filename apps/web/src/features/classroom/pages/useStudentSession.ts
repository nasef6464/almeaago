import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { classroomClient } from '../api/classroom-client';
import type { ClassroomLivePoll, ClassroomStudentState, WhiteboardElement, WhiteboardTheme } from '../api/classroom-types';
import {
  StudentRefreshScheduler, studentRefreshPaths, studentSafetyPaths, studentSupplementalPaths,
  studentPollCount, isStudentStreamSnapshot, type StudentRefreshPath,
} from '../utils/classroomStudentRealtime';
import { ReconnectBackoff } from '../utils/classroomTeacherRealtime';
import { currentStateToken, validUnchangedCurrent, refreshStudentClock } from '../utils/classroomStudentCurrent';
import { xapi } from '../api/classroom-xapi';

type StudentTab = 'questions' | 'whiteboard' | 'step_solver';

export function useStudentSession() {
  const { sessionId = '' } = useParams();
  const { user, loading, getCsrfToken } = useAuth();
  const [state, setState] = useState<ClassroomStudentState | null>(null);
  const [busy, setBusy] = useState(true);
  const [action, setAction] = useState('');
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [tick, setTick] = useState(0);
  const [handRaised, setHandRaised] = useState(false);
  const [handBusy, setHandBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<StudentTab>('questions');
  const [whiteboardElements, setWhiteboardElements] = useState<WhiteboardElement[]>([]);
  const [whiteboardTheme, setWhiteboardTheme] = useState<WhiteboardTheme>('math_grid');
  const [activePoll, setActivePoll] = useState<ClassroomLivePoll | null>(null);
  const [pollBusy, setPollBusy] = useState(false);

  const socketRef = useRef<WebSocket | null>(null);
  const activeSessionRef = useRef(sessionId);
  activeSessionRef.current = sessionId;
  const readControllers = useRef(new Map<StudentRefreshPath, AbortController>());
  const terminalRef = useRef(false);
  const stateTokenRef = useRef('');
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const activePollRef = useRef(activePoll);
  activePollRef.current = activePoll;
  const cancelReads = useCallback(() => {
    for (const controller of readControllers.current.values()) controller.abort();
    readControllers.current.clear();
    stateTokenRef.current = '';
  }, []);
  const joinVersionRef = useRef(0);
  const [joinedSessionId, setJoinedSessionId] = useState('');
  const [loadedSessionId, setLoadedSessionId] = useState('');
  const visibleState =
    joinedSessionId === sessionId && state?.sessionId === sessionId ? state : null;

  // Every endpoint owns its own cancellation/version; a whiteboard event
  // cannot invalidate a question read or a confirmed answer.
  const refreshPath = useCallback(async (path: StudentRefreshPath, parentSignal?: AbortSignal) => {
    if (!sessionId || activeSessionRef.current !== sessionId || parentSignal?.aborted ||
        (path !== 'current' && terminalRef.current)) return;
    if (path === 'whiteboard' && activeTabRef.current !== 'whiteboard') return;
    readControllers.current.get(path)?.abort();
    const controller = new AbortController();
    readControllers.current.set(path, controller);
    const abort = () => controller.abort();
    parentSignal?.addEventListener('abort', abort, { once: true });
    const current = () => activeSessionRef.current === sessionId && !controller.signal.aborted &&
      readControllers.current.get(path) === controller && (path === 'current' || !terminalRef.current);
    try {
      switch (path) {
        case 'current': {
          const prior = stateTokenRef.current;
          const out = await classroomClient.current(sessionId, controller.signal, prior);
          if (!current()) return;
          if (out.unchanged) {
            if (!validUnchangedCurrent(out, prior) || stateTokenRef.current !== prior)
              throw new Error('تعذر التحقق من تحديث الحصة');
            setState(previous => refreshStudentClock(previous, sessionId, out.serverNow));
            setError('');
            break;
          }
          if (out.state.sessionId !== sessionId) throw new Error('تعذر التحقق من جلسة الحصة');
          stateTokenRef.current = currentStateToken(out.stateToken);
          setState(out.state);
          setError('');
          const ended = out.state.status === 'ended' || out.state.status === 'archived';
          terminalRef.current = ended;
          if (ended) {
            for (const [other, pending] of readControllers.current) if (other !== 'current') pending.abort();
            setActivePoll(null);
            setHandRaised(false);
          }
          break;
        }
        case 'whiteboard': {
          const out = await classroomClient.getWhiteboard(sessionId, controller.signal);
          if (!current()) return;
          if (out?.whiteboard) {
            setWhiteboardElements((out.whiteboard.elements || []) as WhiteboardElement[]);
            setWhiteboardTheme(out.whiteboard.theme || 'math_grid');
          } else {
            try {
              const saved = sessionStorage.getItem(`almeaa:whiteboard:${sessionId}`);
              if (saved) {
                const parsed = JSON.parse(saved);
                if (parsed.elements) setWhiteboardElements(parsed.elements);
                if (parsed.theme) setWhiteboardTheme(parsed.theme);
              }
            } catch {}
          }
          break;
        }
        case 'poll': {
          const out = await classroomClient.activePoll(sessionId, controller.signal);
          if (current() && out) setActivePoll(out.poll);
          break;
        }
        case 'hands': {
          const out = await classroomClient.handRaises(sessionId, controller.signal);
          if (current() && out) setHandRaised(Boolean(out.myHandRaised));
          break;
        }
      }
      return current();
    } catch (e) {
      if (!current()) return;
      if (path === 'current') {
        stateTokenRef.current = '';
        setState(null);
        setError(e instanceof Error ? e.message : 'تعذر تحميل حالة الحصة');
      } else if (path === 'whiteboard') {
        try {
          const saved = sessionStorage.getItem(`almeaa:whiteboard:${sessionId}`);
          if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed.elements) setWhiteboardElements(parsed.elements);
            if (parsed.theme) setWhiteboardTheme(parsed.theme);
          }
        } catch {}
      }
    } finally {
      parentSignal?.removeEventListener('abort', abort);
      if (readControllers.current.get(path) === controller) {
        readControllers.current.delete(path);
        if (path === 'current' && !controller.signal.aborted && activeSessionRef.current === sessionId) setBusy(false);
      }
    }
  }, [sessionId]);

  const refresh = useCallback(async () => {
    if (!await refreshPath('current')) return;
    if (activeSessionRef.current !== sessionId || terminalRef.current) return;
    await Promise.all(studentSupplementalPaths(activeTabRef.current === 'whiteboard').map(path => refreshPath(path)));
  }, [sessionId, refreshPath]);

  const enter = useCallback(async () => {
    if (!sessionId || !user?.roles.includes('student')) return;
    const version = ++joinVersionRef.current;
    setBusy(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (activeSessionRef.current !== sessionId || version !== joinVersionRef.current) return;
      const joined=await classroomClient.join(sessionId, csrf);
      if (activeSessionRef.current !== sessionId || version !== joinVersionRef.current) return;
      setJoinedSessionId(sessionId);
      await refresh();

      if(joined.session.status==='live')xapi.recordJoin(sessionId, user.id, user.name || 'طالب', 'dashboard');
    } catch (e) {
      if (activeSessionRef.current !== sessionId || version !== joinVersionRef.current) return;
      setJoinedSessionId('');
      setState(null);
      setError(e instanceof Error ? e.message : 'تعذر الانضمام للحصة');
    } finally {
      if (activeSessionRef.current === sessionId && version === joinVersionRef.current) {
        setLoadedSessionId(sessionId);
        setBusy(false);
      }
    }
  }, [sessionId, user, getCsrfToken, refresh]);

  useEffect(() => {
    cancelReads();
    terminalRef.current = false;
    joinVersionRef.current++;
    setState(null);
    setJoinedSessionId('');
    setLoadedSessionId('');
    setAction('');
    setError('');
    setConnected(false);
    setHandRaised(false);
    setHandBusy(false);
    setActivePoll(null);
    setPollBusy(false);
    setWhiteboardElements([]);
    setWhiteboardTheme('math_grid');
    if (loading || !user?.roles.includes('student') || !sessionId) return;
    void enter();
    return () => {
      cancelReads();
      joinVersionRef.current++;
    };
  }, [loading, user, sessionId, enter, cancelReads]);

  const retry = () => {
    if (joinedSessionId === sessionId) {
      setBusy(true);
      void refresh();
    } else {
      void enter();
    }
  };

  // Load the full board only when the learner chooses that view.
  useEffect(() => {
    if (activeTab !== 'whiteboard' || joinedSessionId !== sessionId || visibleState?.status !== 'live') return;
    void refreshPath('whiteboard');
  }, [activeTab, joinedSessionId, sessionId, visibleState?.status, refreshPath]);

  useEffect(() => {
    socketRef.current?.close();
    socketRef.current = null;
    if (!sessionId || !user || !visibleState || visibleState.status !== 'live') return;
    let stopped = false;
    let retryTimer: number | undefined;
    let streamReady = false;
    let ticks = 0;
    const backoff = new ReconnectBackoff();
    const engine = new StudentRefreshScheduler(async (path, signal) => { await refreshPath(path, signal); }, {
      setTimeout: (handler, ms) => window.setTimeout(handler, ms),
      clearTimeout: handle => window.clearTimeout(handle as number),
    });
    const reconnect = () => {
      if (stopped || retryTimer !== undefined) return;
      retryTimer = window.setTimeout(() => { retryTimer = undefined; connect(); }, backoff.next());
    };
    const connect = () => {
      if (stopped) return;
      try {
        const ws = classroomClient.websocket(sessionId);
        socketRef.current = ws;
        ws.onmessage = event => {
          if (stopped || terminalRef.current) return;
          if (isStudentStreamSnapshot(event.data)) {
            // An HTTP upgrade alone is not successful fanout: Redis may fail
            // immediately afterwards. Reset backoff only after a real snapshot.
            if (!streamReady) {
              streamReady = true;
              setConnected(true);
              backoff.reset();
              // Resync once on a successful subscription to cover any events
              // between the initial GET and subscription, or a disconnected gap.
              engine.schedule(['current', ...studentSupplementalPaths(activeTabRef.current === 'whiteboard')]);
            }
            return;
          }
          const pollCount = studentPollCount(event.data);
          if (pollCount) {
            if (activePollRef.current?.id === pollCount.pollId) {
              setActivePoll(previous => previous?.id === pollCount.pollId
                ? { ...previous, totalVotes: Math.max(previous.totalVotes ?? 0, pollCount.totalVotes) }
                : previous);
            } else {
              // A missed open event is repaired by one debounced poll fetch.
              engine.schedule(['poll']);
            }
          }
          engine.schedule(studentRefreshPaths(event.data, user.id, activeTabRef.current === 'whiteboard'));
        };
        ws.onclose = () => {
          if (stopped) return;
          streamReady = false;
          setConnected(false);
          reconnect();
        };
        ws.onerror = () => { try { ws.close(); } catch { reconnect(); } };
      } catch {
        setConnected(false);
        reconnect();
      }
    };
    connect();
    const poll = window.setInterval(() => {
      if (stopped || terminalRef.current) return;
      engine.schedule(studentSafetyPaths(streamReady && socketRef.current?.readyState === WebSocket.OPEN, ++ticks, activeTabRef.current === 'whiteboard'));
    }, 5000);
    return () => {
      stopped = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      window.clearInterval(poll);
      engine.dispose();
      socketRef.current?.close();
      socketRef.current = null;
      setConnected(false);
    };
  }, [sessionId, user, visibleState?.status, refreshPath]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((x) => x + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const challengeRemaining = useMemo(() => {
    void tick;
    if (!visibleState?.challenge?.timerEndsAt || visibleState.challenge.expired) return 0;
    return Math.max(
      0,
      Math.ceil((Date.parse(visibleState.challenge.timerEndsAt) - Date.now()) / 1000)
    );
  }, [visibleState?.challenge?.timerEndsAt, visibleState?.challenge?.expired, tick]);

  const challengeClosed = Boolean(
    visibleState?.challenge?.competitionEnabled &&
      (visibleState.challenge.expired || challengeRemaining <= 0)
  );

  const serverClock = useMemo(
    () => ({
      now: Date.parse(visibleState?.serverNow ?? ''),
      sampledAt: performance.now(),
    }),
    [visibleState?.serverNow]
  );
  const questionChallengeRemaining = (end?: string | null) => {
    const endsAt = Date.parse(end ?? '');
    if (!Number.isFinite(endsAt)) return null;
    const now = Number.isFinite(serverClock.now)
      ? serverClock.now + (performance.now() - serverClock.sampledAt)
      : Date.now();
    return Math.max(0, Math.ceil((endsAt - now) / 1000));
  };

  const activeQuestion = useMemo(
    () =>
      visibleState?.questions.find((q) => q.ordinal === visibleState.activeQuestionOrdinal) ||
      visibleState?.questions[0] ||
      null,
    [visibleState]
  );

  async function answer(ordinal: number, index: number) {
    if (!sessionId || challengeClosed || joinedSessionId !== sessionId || !visibleState) return;
    const question = visibleState.questions.find(item => item.ordinal === ordinal);
    if (!question || questionChallengeRemaining(question.challengeEndsAt) === 0) return;
    const scope = sessionId;
    setAction(`${ordinal}:${index}`);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (activeSessionRef.current !== scope) return;
      // A write may succeed even if its response is lost. Force the next
      // current read to establish fresh server truth; cancel any pre-write read.
      stateTokenRef.current = '';
      readControllers.current.get('current')?.abort();
      const out = await classroomClient.answer(scope, ordinal, index, csrf);
      if (activeSessionRef.current === scope && !terminalRef.current) {
        // Only the confirmed server response may select an option; grades and
        // reveal state still arrive from the server's current projection.
        setState(previous => previous?.sessionId === scope && previous.status === 'live'
          ? { ...previous, questions: previous.questions.map(item =>
              item.ordinal === out.response.questionOrdinal && item.questionId === question.questionId &&
              item.questionVersion === question.questionVersion
                ? { ...item, selectedOptionIndex: out.response.selectedOptionIndex }
                : item) }
          : previous);
        await refreshPath('current');
      }

      xapi.recordAnswer(scope, user?.id || 'student', user?.name || 'طالب', ordinal, index);
    } catch (e) {
      if (activeSessionRef.current === scope)
        setError(e instanceof Error ? e.message : 'تعذر حفظ الإجابة');
    } finally {
      if (activeSessionRef.current === scope) setAction('');
    }
  }

  async function toggleHandRaise() {
    if (!sessionId || handBusy || joinedSessionId !== sessionId) return;
    const scope = sessionId;
    setHandBusy(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (activeSessionRef.current !== scope) return;
      if (handRaised) {
        await classroomClient.lowerHand(scope, csrf);
        if (activeSessionRef.current === scope && !terminalRef.current) { readControllers.current.get('hands')?.abort(); setHandRaised(false); }
      } else {
        await classroomClient.raiseHand(scope, csrf);
        if (activeSessionRef.current === scope && !terminalRef.current) { readControllers.current.get('hands')?.abort(); setHandRaised(true); }
      }
    } catch (e) {
      if (activeSessionRef.current === scope) {
        setError(e instanceof Error ? e.message : 'تعذر تحديث حالة رفع اليد');
      }
    } finally {
      if (activeSessionRef.current === scope) setHandBusy(false);
    }
  }

  async function voteLivePoll(optionIndex: number) {
    if (!sessionId || !activePoll || activePoll.status !== 'active' || pollBusy) return;
    const scope = sessionId;
    setPollBusy(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (activeSessionRef.current !== scope) return;
      const out = await classroomClient.votePoll(scope, activePoll.id, optionIndex, csrf);
      if (activeSessionRef.current === scope && !terminalRef.current) {
        readControllers.current.get('poll')?.abort();
        setActivePoll(previous => previous?.id === out.poll.id
          ? { ...out.poll, totalVotes: Math.max(previous.totalVotes ?? 0, out.poll.totalVotes ?? 0) }
          : out.poll);
      }
    } catch (e) {
      if (activeSessionRef.current === scope) {
        setError(e instanceof Error ? e.message : 'تعذر تسجيل صوتك');
      }
    } finally {
      if (activeSessionRef.current === scope) setPollBusy(false);
    }
  }

  return {
    sessionId,
    user,
    loading,
    busy,
    action,
    error,
    connected,
    handRaised,
    handBusy,
    activeTab,
    setActiveTab,
    whiteboardElements,
    whiteboardTheme,
    activePoll,
    pollBusy,
    loadedSessionId,
    visibleState,
    retry,
    challengeRemaining,
    challengeClosed,
    questionChallengeRemaining,
    activeQuestion,
    answer,
    toggleHandRaise,
    voteLivePoll,
  };
}
