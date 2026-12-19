import { useMemo } from 'react';
import { classroomClient } from '../api/classroom-client';
import {
  createClassroomRefreshExecutor,
  type ClassroomRefreshExecutorOptions,
  type ClassroomRefreshPathExecutor,
} from '../utils/classroomTeacherRefreshExecutor';

export type { ClassroomRefreshPathExecutor } from '../utils/classroomTeacherRefreshExecutor';
export type UseClassroomTeacherRefreshPathsOptions = Omit<ClassroomRefreshExecutorOptions, 'api'>;

/**
 * Binds the pure refresh executor to the real classroom client and the live
 * hook's state setters. The executor itself lives in utils and is unit-tested
 * against a fake API so each event path is proven to call only its own endpoint.
 */
export function useClassroomTeacherRefreshPaths(
  options: UseClassroomTeacherRefreshPathsOptions,
): ClassroomRefreshPathExecutor {
  const {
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
  } = options;
  return useMemo(
    () =>
      createClassroomRefreshExecutor({
        api: classroomClient,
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
      }),
    [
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
    ],
  );
}
