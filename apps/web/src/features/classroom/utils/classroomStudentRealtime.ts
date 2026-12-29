import { ClassroomRefreshScheduler, parseStreamEvent, type RefreshSchedulerTimers } from './classroomTeacherRealtime.ts';

export type StudentRefreshPath = 'current' | 'whiteboard' | 'poll' | 'hands';

export function studentSupplementalPaths(whiteboardVisible: boolean): readonly StudentRefreshPath[] {
  return whiteboardVisible ? ['poll', 'hands', 'whiteboard'] : ['poll', 'hands'];
}

// The learner never needs staff-only response/attendance totals, and a
// whiteboard in another tab needs no repeated transfer of its full drawing.
export function studentRefreshPaths(
  raw: unknown, studentId: string, whiteboardVisible: boolean,
): readonly StudentRefreshPath[] {
  const event = parseStreamEvent(raw);
  if (!event) return [];
  switch (event.type) {
    case 'question.published': case 'question.revealed': case 'batch.appended': case 'batch.ended':
    case 'session.started': case 'session.ended': case 'competition.updated':
      return ['current'];
    case 'whiteboard.updated':
      return whiteboardVisible ? ['whiteboard'] : [];
    case 'poll.opened': case 'poll.closed':
      return ['poll'];
    case 'hand.raised': case 'hand.lowered':
      return !!event.data && typeof event.data === 'object' &&
        'studentId' in event.data && event.data.studentId === studentId ? ['hands'] : [];
    default: return [];
  }
}

export function studentNeedsRefresh(raw: unknown, studentId: string): boolean {
  return studentRefreshPaths(raw, studentId, true).length > 0;
}

export function isStudentStreamSnapshot(raw: unknown): boolean {
  return parseStreamEvent(raw)?.type === 'snapshot';
}

export function studentPollCount(raw: unknown): { pollId: string; totalVotes: number } | null {
  const event = parseStreamEvent(raw);
  const data = event?.data;
  if (event?.type !== 'poll.updated' || !data || typeof data !== 'object' ||
      !('pollId' in data) || typeof data.pollId !== 'string' || !data.pollId ||
      !('totalVotes' in data) || typeof data.totalVotes !== 'number' ||
      !Number.isSafeInteger(data.totalVotes) || data.totalVotes < 0) return null;
  return { pollId: data.pollId, totalVotes: data.totalVotes };
}

/** 5-second ticks: current only every 30s on a healthy stream, every 5s
 * during outage. Repair missed best-effort supplemental events every 120s
 * on a healthy stream, or 30s during outage. Hidden boards never download. */
export function studentSafetyPaths(
  connected: boolean, tick: number, whiteboardVisible: boolean,
): readonly StudentRefreshPath[] {
  if (!Number.isInteger(tick) || tick < 1) return [];
  const current = !connected || tick % 6 === 0;
  const supplemental = tick % (connected ? 24 : 6) === 0;
  return [...(current ? ['current' as const] : []), ...(supplemental ? studentSupplementalPaths(whiteboardVisible) : [])];
}

// Reuse the tested debounce/single-flight/cancellation engine. Its legacy
// 'presentation' path is an internal slot here, not a teacher endpoint.
export class StudentRefreshScheduler {
  private readonly engine: ClassroomRefreshScheduler;
  constructor(run: (path: StudentRefreshPath, signal: AbortSignal) => Promise<void> | void, timers: RefreshSchedulerTimers) {
    this.engine = new ClassroomRefreshScheduler({
      run: (path, signal) => {
        if (path === 'presentation') return run('current', signal);
        if (path === 'whiteboard' || path === 'poll' || path === 'hands') return run(path, signal);
      },
      timers,
      debounceMs: 400,
    });
  }
  schedule(paths: readonly StudentRefreshPath[]) {
    this.engine.schedule(paths.map(path => path === 'current' ? 'presentation' : path));
  }
  dispose() { this.engine.dispose(); }
}
