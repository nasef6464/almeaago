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
  const [whiteboardSyncError, setWhiteboardSyncError] = useState('');
  const lastPayloadRef = useRef<{ elements: WhiteboardElement[]; theme: WhiteboardTheme } | null>(null);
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
    setWhiteboardSyncError('');
    lastPayloadRef.current = null;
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
      lastPayloadRef.current = { elements: nextElements, theme: nextTheme };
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
          if (saveEpoch === scopeEpoch.current) setWhiteboardSyncError('');
        } catch (e) {
          // Keep local drawing, but never fail silently: students are not
          // seeing this board until a retry succeeds.
          if (saveEpoch === scopeEpoch.current) {
            setWhiteboardSyncError(
              e instanceof Error && e.message
                ? `لم تصل السبورة إلى الطلاب: ${e.message}`
                : 'لم تصل السبورة إلى الطلاب. تحقق من الاتصال ثم أعد المحاولة.',
            );
          }
        } finally {
          if (saveEpoch === scopeEpoch.current) {
            wbInFlightRef.current = Math.max(0, wbInFlightRef.current - 1);
          }
        }
      }, 250);
    },
    [activeLiveSessionRef, getCsrfToken, scopeEpoch, session],
  );

  const retryWhiteboardSync = useCallback(() => {
    const last = lastPayloadRef.current;
    if (last) handleWhiteboardSync(last.elements, last.theme);
  }, [handleWhiteboardSync]);

  return {
    whiteboardSyncError,
    retryWhiteboardSync,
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
