import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { classroomClient } from '../api/classroom-client';
import type {
  ClassroomCompetition,
  ClassroomLivePoll,
  ClassroomPresentation,
  WhiteboardElement,
  WhiteboardTheme,
} from '../api/classroom-types';

type ProjectorMode = 'question' | 'whiteboard' | 'lobby' | 'podium';

export function useClassroomProjector() {
  const { sessionId = '' } = useParams();
  const [snapshot, setSnapshot] = useState<{
    sessionId: string;
    value: ClassroomPresentation;
  } | null>(null);
  const [loadError, setLoadError] = useState<{ sessionId: string; message: string } | null>(null);
  const requestEpoch = useRef(0);
  const presentation = snapshot?.sessionId === sessionId ? snapshot.value : null;
  const error = loadError?.sessionId === sessionId ? loadError.message : '';
  const [tick, setTick] = useState(0);
  const [mode, setMode] = useState<ProjectorMode>('question');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [whiteboardElements, setWhiteboardElements] = useState<WhiteboardElement[]>([]);
  const [whiteboardTheme, setWhiteboardTheme] = useState<WhiteboardTheme>('math_grid');
  const [activePoll, setActivePoll] = useState<ClassroomLivePoll | null>(null);
  const [competition, setCompetition] = useState<ClassroomCompetition | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const pin = sessionId ? sessionStorage.getItem('almeaa:classroom:pin:' + sessionId) || '' : '';

  const refresh = useCallback(async () => {
    if (!sessionId) return;
    const epoch = ++requestEpoch.current;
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
      const out = await classroomClient.presentation(sessionId);
      if (epoch !== requestEpoch.current) return;
      if (!out.presentation || out.presentation.sessionId !== sessionId)
        throw new Error('تعذر تحميل شاشة العرض');
      setSnapshot({ sessionId, value: out.presentation });
      setLoadError(null);

      void classroomClient
        .getWhiteboard(sessionId)
        .then((wbRes) => {
          if (epoch !== requestEpoch.current) return;
          if (wbRes?.whiteboard) {
            setWhiteboardElements((wbRes.whiteboard.elements || []) as WhiteboardElement[]);
            setWhiteboardTheme(wbRes.whiteboard.theme || 'math_grid');
          } else {
            readSessionWhiteboard();
          }
        })
        .catch(() => {
          if (epoch === requestEpoch.current) readSessionWhiteboard();
        });

      void classroomClient
        .activePoll(sessionId)
        .then((pollRes) => {
          if (epoch === requestEpoch.current && pollRes) {
            setActivePoll(pollRes.poll);
          }
        })
        .catch(() => {});

      void classroomClient
        .competition(sessionId)
        .then((compRes) => {
          if (epoch === requestEpoch.current && compRes?.competition) {
            setCompetition(compRes.competition);
          }
        })
        .catch(() => {});
    } catch (e) {
      if (epoch !== requestEpoch.current) return;
      setSnapshot(null);
      setLoadError({
        sessionId,
        message: e instanceof Error ? e.message : 'تعذر تحميل شاشة العرض',
      });
    }
  }, [sessionId]);

  useEffect(() => {
    setSnapshot(null);
    setLoadError(null);
    setActivePoll(null);
    setCompetition(null);
    setWhiteboardElements([]);
    setWhiteboardTheme('math_grid');
    void refresh();
    return () => {
      requestEpoch.current += 1;
    };
  }, [refresh]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((x) => x + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    let stopped = false;
    let retry: number | undefined;

    const connect = () => {
      if (stopped) return;
      try {
        const ws = classroomClient.websocket(sessionId);
        socketRef.current = ws;
        ws.onmessage = () => void refresh();
        ws.onopen = () => void refresh();
        ws.onclose = () => {
          if (!stopped) retry = window.setTimeout(connect, 1500);
        };
        ws.onerror = () => ws.close();
      } catch {
        retry = window.setTimeout(connect, 2000);
      }
    };
    connect();
    const poll = window.setInterval(() => void refresh(), 5000);
    return () => {
      stopped = true;
      if (retry) window.clearTimeout(retry);
      window.clearInterval(poll);
      socketRef.current?.close();
    };
  }, [sessionId, refresh]);

  const active =
    presentation?.questions.find((q) => q.ordinal === presentation.activeQuestionOrdinal) ||
    presentation?.questions[0] ||
    null;
  const agg = presentation?.aggregate.questions.find((q) => q.ordinal === active?.ordinal);

  const remaining = useMemo(() => {
    void tick;
    const challenge = presentation?.challenge;
    if (!challenge?.timerEndsAt || challenge.expired) return 0;
    return Math.max(0, Math.ceil((Date.parse(challenge.timerEndsAt) - Date.now()) / 1000));
  }, [presentation?.challenge?.timerEndsAt, presentation?.challenge?.expired, tick]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  };

  return {
    sessionId,
    presentation,
    error,
    mode,
    setMode,
    isFullscreen,
    whiteboardElements,
    whiteboardTheme,
    activePoll,
    competition,
    pin,
    active,
    agg,
    remaining,
    toggleFullscreen,
  };
}
