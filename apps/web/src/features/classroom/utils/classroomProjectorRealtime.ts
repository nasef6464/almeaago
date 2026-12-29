import type { ClassroomRefreshPath } from './classroomTeacherRealtime';

export type ProjectorMode = 'progress' | 'question' | 'whiteboard' | 'lobby';

// The progress board uses its compact completion-only endpoint instead of
// question presentation. Whiteboard and lobby do not refresh on answer bursts.
export function projectorRefreshPaths(mode: ProjectorMode, event: string): readonly ClassroomRefreshPath[] {
  if (event === 'session.ended') return []; // terminal is handled immediately
  if (mode === 'progress') {
    return ['session.started', 'participant.joined', 'response.updated', 'question.published', 'batch.ended', 'batch.appended'].includes(event)
      ? ['presentation'] : [];
  }
  if (event === 'whiteboard.updated') return mode === 'whiteboard' ? ['whiteboard'] : [];
  if (['poll.opened', 'poll.updated', 'poll.closed'].includes(event)) return mode === 'question' ? ['poll'] : [];
  if (event === 'participant.joined') return ['aggregate'];
  if (event === 'response.updated') return mode === 'question' ? ['aggregate'] : [];
  if (['session.started', 'question.published', 'question.revealed', 'batch.appended', 'batch.ended', 'competition.updated'].includes(event)) return ['presentation'];
  return []; // never fetch for presence, snapshot, hands, unknown events
}

export function projectorSafetyPaths(mode: ProjectorMode): readonly ClassroomRefreshPath[] {
  if (mode === 'whiteboard') return ['presentation', 'whiteboard'];
  if (mode === 'question') return ['presentation', 'poll'];
  return ['presentation'];
}

export function projectorTerminal(status: string): boolean {
  return status === 'ended' || status === 'archived';
}
