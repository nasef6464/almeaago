import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { classroomClient } from '../api/classroom-client';
import type { ClassroomSession, WhiteboardElement, WhiteboardTheme } from '../api/classroom-types';

interface UseClassroomWhiteboardSyncOptions {
  session: ClassroomSession | null;
  scopeEpoch: MutableRefObject<number>;
  activeLiveSessionRef: MutableRefObject<string>;
  getCsrfToken: () => Promise<string>;
}

export function useClassroomWhiteboardSync({
  session,
  scopeEpoch,
  activeLiveSessionRef,
  getCsrfToken,
}: UseClassroomWhiteboardSyncOptions) {
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [whiteboardElements, setWhiteboardElements] = useState<WhiteboardElement[]>([]);
  const [whiteboardTheme, setWhiteboardTheme] = useState<WhiteboardTheme>('math_grid');
  const wbTimerRef = useRef<number | undefined>(undefined);
  const wbPendingRef = useRef(false);
  const wbInFlightRef = useRef(0);
  const wbDirtySeqRef = useRef(0);

  const resetWhiteboardSync = useCallback(() => {
    if (wbTimerRef.current) {
      window.clearTimeout(wbTimerRef.current);
      wbTimerRef.current = undefined;
    }
    wbPendingRef.current = false;
    wbInFlightRef.current = 0;
    wbDirtySeqRef.current += 1;
  }, []);

  const resetWhiteboardState = useCallback(() => {
    setWhiteboardElements([]);
    setWhiteboardTheme('math_grid');
  }, []);

  const getWbDirtySeq = useCallback(() => wbDirtySeqRef.current, []);

  const applyRemoteWhiteboard = useCallback(
    (
      epoch: number,
      sessionId: string,
      wbSeq: number,
      elements: WhiteboardElement[],
      theme: WhiteboardTheme,
    ) => {
      if (
        epoch !== scopeEpoch.current ||
        activeLiveSessionRef.current !== sessionId ||
        wbPendingRef.current ||
        wbInFlightRef.current > 0 ||
        wbSeq !== wbDirtySeqRef.current
      ) {
        return;
      }
      setWhiteboardElements(elements);
      setWhiteboardTheme(theme);
    },
    [activeLiveSessionRef, scopeEpoch],
  );

  useEffect(() => {
    return () => {
      if (wbTimerRef.current) window.clearTimeout(wbTimerRef.current);
    };
  }, []);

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
            csrf,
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
    [activeLiveSessionRef, getCsrfToken, scopeEpoch, session],
  );

  return {
    showWhiteboard,
    setShowWhiteboard,
    whiteboardElements,
    whiteboardTheme,
    resetWhiteboardSync,
    resetWhiteboardState,
    getWbDirtySeq,
    applyRemoteWhiteboard,
    handleWhiteboardSync,
  };
}
