import type { ClassroomStudentCurrentReply, ClassroomStudentState } from '../api/classroom-types';

export function currentStateToken(value: unknown): string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : '';
}

export function validUnchangedCurrent(reply: ClassroomStudentCurrentReply, prior: string): boolean {
  return reply.unchanged === true && !!currentStateToken(prior) &&
    reply.stateToken === prior && typeof reply.serverNow === 'string' &&
    Number.isFinite(Date.parse(reply.serverNow));
}

// A conditional hit changes the clock only, never the active question,
// learner's selections, answer/reveal state, or competition expiry.
export function refreshStudentClock(
  previous: ClassroomStudentState | null, sessionId: string, serverNow: string,
): ClassroomStudentState | null {
  if (!previous || previous.sessionId !== sessionId || previous.status !== 'live') return previous;
  return {
    ...previous,
    serverNow,
    challenge: previous.challenge ? { ...previous.challenge, serverNow } : previous.challenge,
  };
}
