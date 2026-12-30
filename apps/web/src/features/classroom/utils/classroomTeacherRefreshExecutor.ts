import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { classroomClient } from '../api/classroom-client';
import type {
  ClassroomAggregate,
  ClassroomAttendance,
  ClassroomCompetition,
  ClassroomLivePoll,
  ClassroomPresentation,
  ClassroomSession,
  WhiteboardElement,
  WhiteboardTheme,
} from '../api/classroom-types';
import type { ClassroomRefreshPath } from './classroomTeacherRealtime';

/** Only the classroom client reads used by the realtime refresh paths. */
export type ClassroomRefreshApi = Pick<
  typeof classroomClient,
  | 'aggregate'
  | 'presentation'
  | 'getWhiteboard'
  | 'activePoll'
  | 'handRaises'
  | 'attendanceSnapshot'
  | 'competition'
>;

export type ClassroomRefreshPathExecutor = (
  sessionId: string,
  epoch: number,
  path: ClassroomRefreshPath,
  signal: AbortSignal,
) => Promise<void>;

export interface ClassroomRefreshExecutorOptions {
  api: ClassroomRefreshApi;
  scopeEpoch: MutableRefObject<number>;
  sessionRef: MutableRefObject<ClassroomSession | null>;
  getWbDirtySeq: () => number;
  applyRemoteWhiteboard: (
    epoch: number,
    sessionId: string,
    wbSeq: number,
    elements: WhiteboardElement[],
    theme: WhiteboardTheme,
  ) => void;
  setPresentation: Dispatch<SetStateAction<ClassroomPresentation | null>>;
  setSession: Dispatch<SetStateAction<ClassroomSession | null>>;
  setActivePoll: Dispatch<SetStateAction<ClassroomLivePoll | null>>;
  setRaisedHands: Dispatch<SetStateAction<string[]>>;
  setAttendance: Dispatch<SetStateAction<ClassroomAttendance | null>>;
  setCompetition: Dispatch<SetStateAction<ClassroomCompetition | null>>;
}

/** Require one complete, internally consistent attendance snapshot for this session. */
export function validAttendanceSnapshot(value:ClassroomAttendance|undefined,sessionId:string):value is ClassroomAttendance{
 if(!value||value.sessionId!==sessionId||!Array.isArray(value.rows)||!Number.isSafeInteger(value.expected)||value.expected!==value.rows.length)return false;
 const counts={present:0,late:0,absent:0,excused:0};let joined=0;
 const ids=new Set<string>();
 for(const row of value.rows){
  if(!row||typeof row.studentId!=='string'||!row.studentId||ids.has(row.studentId)||!Object.hasOwn(counts,row.attendanceStatus)||row.studentName!==undefined&&typeof row.studentName!=='string')return false;
  ids.add(row.studentId);counts[row.attendanceStatus]++;
  if(row.joinedAt)joined++;
 }
 return value.joined===joined&&value.present===counts.present&&value.late===counts.late&&value.absent===counts.absent&&value.excused===counts.excused;
}

/**
 * Builds the executor for one refresh path. It is injected with the classroom
 * API and state setters so behaviour can be tested without React, and so every
 * path maps to exactly the endpoint it owns:
 *   aggregate          -> GET aggregate
 *   presentation       -> GET presentation
 *   whiteboard         -> GET whiteboard
 *   poll               -> GET active poll
 *   hands              -> GET hand raises
 *   attendance         -> GET attendance snapshot
 *   competition        -> GET competition
 *
 * Each request gets the scheduler's AbortSignal and re-checks the epoch and
 * session id before (and after) awaiting, so an aborted or superseded request
 * never writes into the next session's state.
 */
export function createClassroomRefreshExecutor(
  options: ClassroomRefreshExecutorOptions,
): ClassroomRefreshPathExecutor {
  const {
    api,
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

  let lastAggregate: { epoch: number; value: ClassroomAggregate; sequence: number } | null = null;
  let aggregateSequence = 0;
  return async (sessionId, epoch, path, signal) => {
    const isStale = () =>
      signal.aborted || epoch !== scopeEpoch.current || sessionRef.current?.id !== sessionId;
    if (isStale()) return;
    switch (path) {
      case 'aggregate': {
        const out = await api.aggregate(sessionId, signal);
        if (isStale()) return;
        if (out.aggregate.sessionId !== sessionId) return;
        lastAggregate = { epoch, value: out.aggregate, sequence: ++aggregateSequence };
        // The separate aggregate is valid only for the question/batch already
        // displayed. A concurrent publish owns any new presentation.
        setPresentation((current) =>
          current?.sessionId === sessionId &&
          current.activeBatchId === out.aggregate.activeBatchId &&
          current.activeQuestionOrdinal === out.aggregate.activeQuestionOrdinal
            ? { ...current, aggregate: out.aggregate } : current,
        );
        if (out.aggregate.status === 'ended' || out.aggregate.status === 'archived') {
          setSession(current => current?.id === sessionId ? { ...current, status: out.aggregate.status } : current);
        }
        return;
      }
      case 'presentation': {
        const before = aggregateSequence;
        const out = await api.presentation(sessionId, signal);
        if (isStale() || out.presentation.sessionId !== sessionId) return;
        const newer = lastAggregate?.epoch === epoch && lastAggregate.sequence > before &&
          lastAggregate.value.sessionId === sessionId ? lastAggregate.value : null;
        if (newer && (newer.status === 'ended' || newer.status === 'archived') && out.presentation.status === 'live') return;
        const value = newer && newer.status === out.presentation.status &&
          newer.activeBatchId === out.presentation.activeBatchId &&
          newer.activeQuestionOrdinal === out.presentation.activeQuestionOrdinal
          ? { ...out.presentation, aggregate: newer } : out.presentation;
        setPresentation(value);
        setSession((current) =>
          current?.id === sessionId
            ? {
                ...current,
                status: out.presentation.status,
                activeBatchId: out.presentation.activeBatchId,
                activeQuestionOrdinal: out.presentation.activeQuestionOrdinal,
              }
            : current,
        );
        return;
      }
      case 'whiteboard': {
        const dirtySeq = getWbDirtySeq();
        const out = await api.getWhiteboard(sessionId, signal);
        if (isStale() || !out?.whiteboard) return;
        applyRemoteWhiteboard(
          epoch,
          sessionId,
          dirtySeq,
          (out.whiteboard.elements || []) as WhiteboardElement[],
          out.whiteboard.theme || 'math_grid',
        );
        return;
      }
      case 'poll': {
        const out = await api.activePoll(sessionId, signal);
        if (isStale() || !out) return;
        setActivePoll(out.poll);
        return;
      }
      case 'hands': {
        const out = await api.handRaises(sessionId, signal);
        if (isStale() || !out) return;
        setRaisedHands(out.raisedHands || []);
        return;
      }
      case 'attendance': {
        let out: Awaited<ReturnType<ClassroomRefreshApi['attendanceSnapshot']>>;
        try{out=await api.attendanceSnapshot(sessionId,signal)}catch(error){
          if(!isStale())setAttendance(null);
          throw error;
        }
        if(isStale())return;
        if(!validAttendanceSnapshot(out?.attendance,sessionId)){setAttendance(null);return}
        setAttendance(out.attendance);
        // The header reads presentation.aggregate.joinedCount first; keep that
        // count fresh from the attendance snapshot without a presentation fetch.
        setPresentation((current) =>
          current?.sessionId === sessionId
            ? { ...current, aggregate: { ...current.aggregate, joinedCount: out.attendance.joined } }
            : current,
        );
        return;
      }
      case 'competition': {
        const out = await api.competition(sessionId, signal);
        if (isStale()) return;
        setCompetition(out.competition);
        // presentation.challenge is the first source for the derived challenge;
        // mirror the fresh competition state so competition.updated alone updates it.
        setPresentation((current) =>
          current?.sessionId === sessionId
            ? { ...current, challenge: out.competition.state }
            : current,
        );
        return;
      }
    }
  };
}
