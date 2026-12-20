import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { classroomClient } from '../api/classroom-client';
import type { ClassroomLivePoll, ClassroomStudentState, WhiteboardElement, WhiteboardTheme } from '../api/classroom-types';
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
  const readVersionRef = useRef(0);
  const joinVersionRef = useRef(0);
  const [joinedSessionId, setJoinedSessionId] = useState('');
  const [loadedSessionId, setLoadedSessionId] = useState('');
  const visibleState =
    joinedSessionId === sessionId && state?.sessionId === sessionId ? state : null;

  // Load latest student state + live classroom tools
  const refresh = useCallback(async () => {
    if (!sessionId || activeSessionRef.current !== sessionId) return;
    const version = ++readVersionRef.current;
    const readSessionWhiteboard = () => {
      try {
        const wbRaw = sessionStorage.getItem(`almeaa:whiteboard:${sessionId}`);
        if (wbRaw) {
          const parsed = JSON.parse(wbRaw);
          if (parsed.elements) setWhiteboardElements(parsed.elements);
          if (parsed.theme) setWhiteboardTheme(parsed.theme);
        }
      } catch {}
    };
    try {
      const out = await classroomClient.current(sessionId);
      if (activeSessionRef.current !== sessionId || version !== readVersionRef.current) return;
      if (out.state.sessionId !== sessionId) throw new Error('تعذر التحقق من جلسة الحصة');
      setState(out.state);
      setError('');

      void classroomClient
        .getWhiteboard(sessionId)
        .then((wbRes) => {
          if (activeSessionRef.current !== sessionId || version !== readVersionRef.current) return;
          if (wbRes?.whiteboard) {
            setWhiteboardElements((wbRes.whiteboard.elements || []) as WhiteboardElement[]);
            setWhiteboardTheme(wbRes.whiteboard.theme || 'math_grid');
          } else {
            readSessionWhiteboard();
          }
        })
        .catch(() => {
          if (activeSessionRef.current === sessionId && version === readVersionRef.current) {
            readSessionWhiteboard();
          }
        });

      void classroomClient
        .activePoll(sessionId)
        .then((pollRes) => {
          if (
            activeSessionRef.current === sessionId &&
            version === readVersionRef.current &&
            pollRes
          ) {
            setActivePoll(pollRes.poll);
          }
        })
        .catch(() => {});

      void classroomClient
        .handRaises(sessionId)
        .then((handRes) => {
          if (
            activeSessionRef.current === sessionId &&
            version === readVersionRef.current &&
            handRes
          ) {
            setHandRaised(Boolean(handRes.myHandRaised));
          }
        })
        .catch(() => {});
    } catch (e) {
      if (activeSessionRef.current !== sessionId || version !== readVersionRef.current) return;
      setState(null);
      setError(e instanceof Error ? e.message : 'تعذر تحميل حالة الحصة');
    } finally {
      if (activeSessionRef.current === sessionId && version === readVersionRef.current)
        setBusy(false);
    }
  }, [sessionId]);

  const enter = useCallback(async () => {
    if (!sessionId || !user?.roles.includes('student')) return;
    const version = ++joinVersionRef.current;
    setBusy(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (activeSessionRef.current !== sessionId || version !== joinVersionRef.current) return;
      await classroomClient.join(sessionId, csrf);
      if (activeSessionRef.current !== sessionId || version !== joinVersionRef.current) return;
      setJoinedSessionId(sessionId);
      await refresh();

      xapi.recordJoin(sessionId, user.id, user.name || 'طالب', 'dashboard');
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
    readVersionRef.current++;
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
      readVersionRef.current++;
      joinVersionRef.current++;
    };
  }, [loading, user, sessionId, enter]);

  const retry = () => {
    if (joinedSessionId === sessionId) {
      setBusy(true);
      void refresh();
    } else {
      void enter();
    }
  };

  useEffect(() => {
    socketRef.current?.close();
    socketRef.current = null;
    if (!sessionId || !user || !visibleState || visibleState.status !== 'live') return;
    let stopped = false;
    let retryTimer: number | undefined;

    const connect = () => {
      if (stopped) return;
      try {
        const ws = classroomClient.websocket(sessionId);
        socketRef.current = ws;
        ws.onopen = () => {
          setConnected(true);
          void refresh();
        };
        ws.onmessage = () => void refresh();
        ws.onclose = () => {
          setConnected(false);
          if (!stopped) retryTimer = window.setTimeout(connect, 1500);
        };
        ws.onerror = () => ws.close();
      } catch {
        setConnected(false);
        retryTimer = window.setTimeout(connect, 2000);
      }
    };
    connect();
    const poll = window.setInterval(() => void refresh(), 5000);
    return () => {
      stopped = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      window.clearInterval(poll);
      socketRef.current?.close();
      setConnected(false);
    };
  }, [sessionId, user, visibleState?.status, refresh]);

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
      await classroomClient.answer(scope, ordinal, index, csrf);
      if (activeSessionRef.current === scope) await refresh();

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
        if (activeSessionRef.current === scope) setHandRaised(false);
      } else {
        await classroomClient.raiseHand(scope, csrf);
        if (activeSessionRef.current === scope) setHandRaised(true);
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
      if (activeSessionRef.current === scope) setActivePoll(out.poll);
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
