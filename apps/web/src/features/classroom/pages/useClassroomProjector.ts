import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { classroomClient } from '../api/classroom-client';
import type { ClassroomAggregate, ClassroomLivePoll, ClassroomPresentation, ClassroomSessionStatus, WhiteboardElement, WhiteboardTheme } from '../api/classroom-types';
import { ClassroomRefreshScheduler, parseStreamEvent, ReconnectBackoff } from '../utils/classroomTeacherRealtime';
import { projectorRefreshPaths, projectorSafetyPaths, projectorTerminal, type ProjectorMode } from '../utils/classroomProjectorRealtime';

type Progress = Awaited<ReturnType<typeof classroomClient.projectorProgress>>['progress'];

export function useClassroomProjector() {
  const { sessionId = '' } = useParams();
  const [view, setView] = useState<{ sessionId: string; mode: ProjectorMode }>({ sessionId, mode: 'question' });
  const mode = view.sessionId === sessionId ? view.mode : 'question';
  const setMode = (next: ProjectorMode) => setView({ sessionId, mode: next });
  const [status, setStatus] = useState<{ sessionId: string; value: ClassroomSessionStatus } | null>(null);
  const terminal = status?.sessionId === sessionId && projectorTerminal(status.value);
  const [presentationSnapshot, setPresentation] = useState<ClassroomPresentation | null>(null);
  const [loadError, setLoadError] = useState<{ sessionId: string; message: string } | null>(null);
  const [tick, setTick] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [whiteboard, setWhiteboard] = useState<{ sessionId: string; elements: WhiteboardElement[]; theme: WhiteboardTheme } | null>(null);
  const [pollSnapshot, setActivePoll] = useState<{ sessionId: string; poll: ClassroomLivePoll | null } | null>(null);
  const [progressSnapshot, setProgress] = useState<{ sessionId: string; rows: Progress } | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const engineRef = useRef<ClassroomRefreshScheduler | null>(null);
  const mountReadComplete = useRef(false);
  const sessionRef = useRef(sessionId);
  sessionRef.current = sessionId;
  const terminalRef = useRef('');
  if (terminalRef.current && terminalRef.current !== sessionId) terminalRef.current = '';
  const finish = (id: string, value: ClassroomSessionStatus) => {
    if (sessionRef.current !== id) return;
    terminalRef.current = id;
    engineRef.current?.dispose();
    setStatus({ sessionId: id, value });
    setPresentation(null);
    setProgress(null);
    setWhiteboard(null);
    setActivePoll(null);
    setLoadError(null);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // Switching board mode aborts previous reads, but leaves one socket connected.
  useEffect(() => {
    if (!sessionId || terminal || terminalRef.current === sessionId) return;
    setPresentation(null);
    setProgress(null);
    setWhiteboard(null);
    setActivePoll(null);
    setLoadError(null);
    const current = (signal: AbortSignal) => !signal.aborted && sessionRef.current === sessionId && terminalRef.current !== sessionId && modeRef.current === mode;
    let aggregateSequence = 0;
    let latestAggregate: ClassroomAggregate | null = null;
    const engine = new ClassroomRefreshScheduler({
      timers: { setTimeout: (callback, delay) => window.setTimeout(callback, delay), clearTimeout: handle => window.clearTimeout(handle as number) },
      debounceMs: 500,
      run: async (path, signal) => {
        if (!current(signal)) return;
        if (path === 'presentation') {
          if (mode === 'progress') {
            const out = await classroomClient.projectorProgress(sessionId, signal);
            if (!current(signal)) return;
            if (projectorTerminal(out.status)) { finishRef.current(sessionId, out.status); return; }
            setStatus({ sessionId, value: out.status });
            setProgress({ sessionId, rows: out.progress });
          } else {
            const before = aggregateSequence;
            const out = await classroomClient.presentation(sessionId, signal);
            if (!current(signal)) return;
            if (out.presentation.sessionId !== sessionId) throw new Error('تعذر تحميل شاشة العرض');
            if (projectorTerminal(out.presentation.status)) { finishRef.current(sessionId, out.presentation.status); return; }
            setStatus({ sessionId, value: out.presentation.status });
            const newer = aggregateSequence > before ? latestAggregate : null;
            setPresentation(newer && newer.status === out.presentation.status &&
              newer.activeBatchId === out.presentation.activeBatchId && newer.activeQuestionOrdinal === out.presentation.activeQuestionOrdinal
              ? { ...out.presentation, aggregate: newer } : out.presentation);
          }
          setLoadError(null);
          return;
        }
        if (path === 'aggregate') {
          const out = await classroomClient.aggregate(sessionId, signal);
          if (!current(signal)) return;
          if (out.aggregate.sessionId !== sessionId) throw new Error('تعذر تحميل شاشة العرض');
          if (projectorTerminal(out.aggregate.status)) { finishRef.current(sessionId, out.aggregate.status); return; }
          aggregateSequence += 1;
          latestAggregate = out.aggregate;
          setPresentation(previous =>
            previous?.sessionId === sessionId && previous.activeBatchId === out.aggregate.activeBatchId && previous.activeQuestionOrdinal === out.aggregate.activeQuestionOrdinal
              ? { ...previous, aggregate: out.aggregate } : previous);
          return;
        }
        if (path === 'whiteboard') {
          const out = await classroomClient.getWhiteboard(sessionId, signal);
          if (current(signal)) setWhiteboard({ sessionId, elements: out.whiteboard.elements || [], theme: out.whiteboard.theme || 'math_grid' });
        }
        if (path === 'poll') {
          const out = await classroomClient.activePoll(sessionId, signal);
          if (current(signal)) setActivePoll({ sessionId, poll: out.poll });
        }
      },
      onError: (error, path) => {
        if (engine.isDisposed || sessionRef.current !== sessionId || modeRef.current !== mode || terminalRef.current === sessionId) return;
        if (path === 'poll') { setActivePoll(null); return; }
        if (path === 'whiteboard') { setWhiteboard(null); return; }
        setPresentation(null);
        setProgress(null);
        setWhiteboard(null);
        setActivePoll(null);
        setStatus(null);
        setLoadError({ sessionId, message: error instanceof Error ? error.message : 'تعذر تحميل شاشة العرض' });
      },
    });
    engineRef.current = engine;
    mountReadComplete.current = false;
    void engine.runNow(projectorSafetyPaths(mode)).then(() => { if (engineRef.current === engine) mountReadComplete.current = true; });
    return () => {
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [sessionId, mode, terminal]);

  // Connection lifecycle is independent of mode: only one socket, capped
  // reconnect with jitter, one compact safety refresh per visible mode.
  useEffect(() => {
    if (!sessionId || terminal || terminalRef.current === sessionId) return;
    let stopped = false;
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let openedOnce = false;
    let safetyTicks = 0;
    const backoff = new ReconnectBackoff();
    const scheduleReconnect = () => {
      if (stopped || terminalRef.current === sessionId || retry !== undefined) return;
      retry = window.setTimeout(() => { retry = undefined; connect(); }, backoff.next());
    };
    const connect = () => {
      if (stopped || terminalRef.current === sessionId) return;
      try {
        const ws = classroomClient.websocket(sessionId);
        socket = ws;
        ws.onmessage = event => {
          if (stopped || terminalRef.current === sessionId) return;
          const parsed = parseStreamEvent(event.data);
          if (!parsed) return;
          if (parsed.type === 'session.ended') { finishRef.current(sessionId, 'ended'); return; }
          engineRef.current?.schedule(projectorRefreshPaths(modeRef.current, parsed.type));
        };
        ws.onopen = () => {
          if (stopped) return;
          const recovering = openedOnce || backoff.attempts > 0 || mountReadComplete.current;
          openedOnce = true;
          backoff.reset();
          if (recovering) engineRef.current?.schedule(projectorSafetyPaths(modeRef.current));
        };
        ws.onclose = () => { socket = null; scheduleReconnect(); };
        ws.onerror = () => ws.close();
      } catch { scheduleReconnect(); }
    };
    connect();
    const poll = window.setInterval(() => {
      if (stopped || terminalRef.current === sessionId) return;
      if (socket?.readyState !== WebSocket.OPEN || ++safetyTicks >= 6) {
        safetyTicks = 0;
        engineRef.current?.schedule(projectorSafetyPaths(modeRef.current));
      }
    }, 5000);
    return () => {
      stopped = true;
      if (retry !== undefined) window.clearTimeout(retry);
      window.clearInterval(poll);
      if (socket) {
        socket.onmessage = null;
        socket.onopen = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.close();
      }
    };
  }, [sessionId, terminal]);

  const presentation = !terminal && mode !== 'progress' && presentationSnapshot?.sessionId === sessionId ? presentationSnapshot : null;
  const timerEnabled = Boolean(presentation?.challenge?.competitionEnabled);
  useEffect(() => {
    if (!timerEnabled || terminal) return;
    const timer = window.setInterval(() => setTick(x => x + 1), 1000);
    return () => window.clearInterval(timer);
  }, [timerEnabled, terminal]);

  const error = loadError?.sessionId === sessionId ? loadError.message : '';
  const active = presentation?.questions.find(q => q.ordinal === presentation.activeQuestionOrdinal) || presentation?.questions[0] || null;
  const agg = presentation?.aggregate.questions.find(q => q.ordinal === active?.ordinal);
  const remaining = useMemo(() => {
    void tick;
    const challenge = presentation?.challenge;
    if (!challenge?.timerEndsAt || challenge.expired) return 0;
    return Math.max(0, Math.ceil((Date.parse(challenge.timerEndsAt) - Date.now()) / 1000));
  }, [presentation?.challenge?.timerEndsAt, presentation?.challenge?.expired, tick]);
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    else document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
  };
  const pin = !terminal && !error && status?.sessionId === sessionId && sessionId ? sessionStorage.getItem('almeaa:classroom:pin:' + sessionId) || '' : '';
  return {
    sessionId, presentation, error, mode, setMode, isFullscreen, terminal,
    whiteboardElements: !terminal && !error && mode === 'whiteboard' && whiteboard?.sessionId === sessionId ? whiteboard.elements : [],
    whiteboardTheme: !terminal && !error && mode === 'whiteboard' && whiteboard?.sessionId === sessionId ? whiteboard.theme : 'math_grid',
    activePoll: !terminal && !error && mode === 'question' && pollSnapshot?.sessionId === sessionId ? pollSnapshot.poll : null,
    progress: !terminal && !error && mode === 'progress' && progressSnapshot?.sessionId === sessionId ? progressSnapshot.rows : [],
    pin, active, agg, remaining, toggleFullscreen,
  };
}
