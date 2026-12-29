import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { classroomClient } from '../api/classroom-client';
import type {
  ClassroomAttendance,
  ClassroomCompetition,
  ClassroomLivePoll,
  ClassroomPresentation,
  ClassroomReport,
  ClassroomSession,
  WhiteboardElement,
  WhiteboardTheme,
} from '../api/classroom-types';
import {
  ClassroomRefreshScheduler,
  FULL_REFRESH_PATHS,
  REFRESH_DEBOUNCE_MS,
  ReconnectBackoff,
  type ClassroomRefreshPath,
  type RefreshSchedulerTimers,
} from '../utils/classroomTeacherRealtime';
import { useClassroomTeacherRefreshPaths } from './useClassroomTeacherRefreshPaths';

const REFRESH_ERROR_MESSAGE = 'تعذر تحديث الحالة الحية';
const SAFETY_POLL_MS = 5000;
// The pre-existing refresh swallowed failures for these three side queries.
const SILENT_REFRESH_PATHS: ReadonlySet<ClassroomRefreshPath> = new Set(['whiteboard', 'poll', 'hands']);

interface UseClassroomTeacherLiveOptions {
  session: ClassroomSession | null;
  setSession: Dispatch<SetStateAction<ClassroomSession | null>>;
  scopeEpoch: MutableRefObject<number>;
  loadedReportSessionIdRef: MutableRefObject<string>;
  setReport: Dispatch<SetStateAction<ClassroomReport | null>>;
  setError: Dispatch<SetStateAction<string>>;
  getWbDirtySeq: () => number;
  applyRemoteWhiteboard: (
    epoch: number,
    sessionId: string,
    wbSeq: number,
    elements: WhiteboardElement[],
    theme: WhiteboardTheme,
  ) => void;
}

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

/**
 * Live session snapshot + realtime channel for the teacher page.
 *
 * WebSocket messages are routed by event type to a single refresh path (see
 * classroomTeacherRealtime.ts), coalesced inside a 280ms window and guarded per
 * path. Every request is abortable; switching session/scope or unmounting
 * disposes the scheduler and the socket, clears timer state, and stale
 * completions are ignored by both signal and epoch checks.
 */
export function useClassroomTeacherLive(options: UseClassroomTeacherLiveOptions) {
  const {
    session,
    setSession,
    scopeEpoch,
    loadedReportSessionIdRef,
    setReport,
    setError,
    getWbDirtySeq,
    applyRemoteWhiteboard,
  } = options;

  const [presentation, setPresentation] = useState<ClassroomPresentation | null>(null);
  const [attendance, setAttendance] = useState<ClassroomAttendance | null>(null);
  const [competition, setCompetition] = useState<ClassroomCompetition | null>(null);
  const [activePoll, setActivePoll] = useState<ClassroomLivePoll | null>(null);
  const [raisedHands, setRaisedHands] = useState<string[]>([]);
  const [clockTick, setClockTick] = useState(0);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const engineRef = useRef<ClassroomRefreshScheduler | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick((x) => x + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const executePath = useClassroomTeacherRefreshPaths({
    scopeEpoch,
    sessionRef,
    getWbDirtySeq,
    applyRemoteWhiteboard,
    setPresentation,
    setSession,
    setActivePoll,
    setRaisedHands,
    setAttendance,
    setCompetition,
  });

  /** Run refresh paths immediately (default: all six safety paths) and await the cycle. */
  const refreshLive = useCallback(
    async (paths: readonly ClassroomRefreshPath[] = FULL_REFRESH_PATHS) => {
      const engine = engineRef.current;
      if (!engine) return;
      await engine.runNow(paths);
    },
    [],
  );

  const resetLiveState = useCallback(() => {
    setPresentation(null);
    setAttendance(null);
    setCompetition(null);
    setActivePoll(null);
    setRaisedHands([]);
  }, []);

  const sessionId = session?.id;
  const sessionEnded = session?.status === 'ended' || session?.status === 'archived';

  // Ended/archived sessions load the final report once per session; the read is abortable.
  useEffect(() => {
    if (!sessionId || !sessionEnded) return;
    if (loadedReportSessionIdRef.current === sessionId) return;
    const epoch = scopeEpoch.current;
    const controller = new AbortController();
    void (async () => {
      try {
        const out = await classroomClient.report(sessionId, controller.signal);
        if (controller.signal.aborted || epoch !== scopeEpoch.current) return;
        loadedReportSessionIdRef.current = out.report.sessionId || sessionId;
        setReport(out.report);
      } catch (error) {
        if (!controller.signal.aborted && epoch === scopeEpoch.current) {
          setError(error instanceof Error ? error.message : REFRESH_ERROR_MESSAGE);
        }
      }
    })();
    return () => controller.abort();
  }, [sessionId, sessionEnded, loadedReportSessionIdRef, scopeEpoch, setError, setReport]);

  const liveSessionId = session?.status === 'live' ? session.id : '';

  // Realtime channel: owns the socket, reconnect backoff, debounce scheduler and safety poll.
  useEffect(() => {
    if (!liveSessionId) return;
    const epoch = scopeEpoch.current;
    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let openedOnce = false;
    let mountCycleDone = false;
    const backoff = new ReconnectBackoff();
    const timers: RefreshSchedulerTimers = {
      setTimeout: (handler, ms) => window.setTimeout(handler, ms),
      clearTimeout: (handle) => window.clearTimeout(handle as number),
    };
    const engine = new ClassroomRefreshScheduler({
      timers,
      debounceMs: REFRESH_DEBOUNCE_MS,
      run: (path, signal) => executePath(liveSessionId, epoch, path, signal),
      onError: (error, path) => {
        if (disposed || SILENT_REFRESH_PATHS.has(path) || isAbortError(error)) return;
        setError(error instanceof Error ? error.message : REFRESH_ERROR_MESSAGE);
      },
    });
    engineRef.current = engine;

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== undefined) return;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        connect();
      }, backoff.next());
    };

    const connect = () => {
      if (disposed) return;
      try {
        const ws = classroomClient.websocket(liveSessionId);
        socket = ws;
        ws.onmessage = (event) => {
          if (!disposed && typeof event.data === 'string') engine.ingest(event.data);
        };
        ws.onopen = () => {
          if (disposed) return;
          backoff.reset();
          // The mount refresh covers a socket that opens while it is still
          // running. Any later open (reconnect, or first open after a delayed
          // retry) resyncs everything because events may have been missed.
          if (openedOnce || mountCycleDone) engine.schedule(FULL_REFRESH_PATHS);
          openedOnce = true;
        };
        ws.onclose = () => {
          socket = null;
          scheduleReconnect();
        };
        ws.onerror = () => {
          try {
            ws.close();
          } catch {
            scheduleReconnect();
          }
        };
      } catch {
        scheduleReconnect();
      }
    };

    connect();
    void engine.runNow(FULL_REFRESH_PATHS).then(() => {
      mountCycleDone = true;
    });
    let safetyTicks=0;
    const pollTimer = window.setInterval(() => {
      if (!disposed && (socket?.readyState!==WebSocket.OPEN||++safetyTicks>=6)) {
        safetyTicks=0;void engine.runNow(FULL_REFRESH_PATHS);
      }
    }, SAFETY_POLL_MS);

    return () => {
      disposed = true;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      window.clearInterval(pollTimer);
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onclose = null;
        socket.onerror = null;
        try {
          socket.close();
        } catch {
          // socket already closed
        }
      }
      socket = null;
    };
  }, [liveSessionId, executePath, scopeEpoch, setError]);

  return {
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
  };
}
