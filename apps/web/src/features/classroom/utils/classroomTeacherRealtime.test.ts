import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ClassroomRefreshScheduler,
  FULL_REFRESH_PATHS,
  RECONNECT_BASE_MS,
  RECONNECT_CAP_MS,
  REFRESH_DEBOUNCE_MS,
  ReconnectBackoff,
  parseStreamEvent,
  reconnectDelay,
  refreshPathsForEvent,
  type ClassroomRefreshPath,
  type RefreshSchedulerTimers,
} from './classroomTeacherRealtime.ts';
import {
  createClassroomRefreshExecutor,
  validAttendanceSnapshot,
  type ClassroomRefreshApi,
} from './classroomTeacherRefreshExecutor.ts';

class FakeTimers implements RefreshSchedulerTimers {
  private now = 0;
  private sequence = 0;
  private readonly tasks = new Map<number, { at: number; handler: () => void }>();

  setTimeout(handler: () => void, ms: number): unknown {
    const id = ++this.sequence;
    this.tasks.set(id, { at: this.now + ms, handler });
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.tasks.delete(handle as number);
  }

  get pending(): number {
    return this.tasks.size;
  }

  advance(ms: number): void {
    this.now += ms;
    for (;;) {
      const due = [...this.tasks.entries()]
        .filter(([, task]) => task.at <= this.now)
        .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break;
      this.tasks.delete(due[0]);
      due[1].handler();
    }
  }
}

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** Real Go wire shape: StreamEvent has no json tags, so fields are PascalCase. */
function streamMessage(type: string, data: unknown = {}): string {
  return JSON.stringify({
    Type: type,
    SessionID: 'session-1',
    At: '2026-12-19T00:00:00Z',
    Data: data,
  });
}

test('parseStreamEvent accepts the real PascalCase envelope and lowercase event.type/data', () => {
  assert.deepEqual(parseStreamEvent(streamMessage('response.updated', { ordinal: 3 })), {
    type: 'response.updated',
    data: { ordinal: 3 },
  });
  assert.deepEqual(parseStreamEvent(JSON.stringify({ type: 'whiteboard.updated', data: { revision: 2 } })), {
    type: 'whiteboard.updated',
    data: { revision: 2 },
  });
  assert.equal(parseStreamEvent('not json'), null);
  assert.equal(parseStreamEvent('null'), null);
  assert.equal(parseStreamEvent(JSON.stringify({ Data: {} })), null);
  assert.equal(parseStreamEvent(null), null);
});

test('refreshPathsForEvent maps every server event type to exactly its own refresh path', () => {
  const expected: Record<string, ClassroomRefreshPath[]> = {
    'response.updated': ['aggregate'],
    'whiteboard.updated': ['whiteboard'],
    'poll.opened': ['poll'],
    'poll.updated': ['poll'],
    'poll.closed': ['poll'],
    'hand.raised': ['hands'],
    'hand.lowered': ['hands'],
    'participant.joined': ['attendance'],
    'attendance.updated': ['attendance'],
    'competition.updated': ['competition'],
    'session.started': ['presentation'],
    'session.ended': ['presentation', 'competition'],
    'question.published': ['presentation', 'competition'],
    'question.revealed': ['presentation'],
    'batch.appended': ['presentation'],
    'batch.ended': ['presentation', 'competition'],
    'presence.count': [],
    snapshot: [],
  };
  for (const [type, paths] of Object.entries(expected)) {
    assert.deepEqual([...refreshPathsForEvent(type)], paths, type);
  }
  assert.deepEqual([...refreshPathsForEvent('unknown.event')], []);
});

test('scheduler routes each event only to the paths owned by its type (no cross-path requests)', async () => {
  const cases: Array<[string, ClassroomRefreshPath[]]> = [
    ['response.updated', ['aggregate']],
    ['whiteboard.updated', ['whiteboard']],
    ['poll.opened', ['poll']],
    ['poll.updated', ['poll']],
    ['poll.closed', ['poll']],
    ['hand.raised', ['hands']],
    ['hand.lowered', ['hands']],
    ['participant.joined', ['attendance']],
    ['attendance.updated', ['attendance']],
    ['competition.updated', ['competition']],
    ['question.published', ['presentation', 'competition']],
    ['question.revealed', ['presentation']],
    ['batch.appended', ['presentation']],
    ['batch.ended', ['presentation', 'competition']],
    ['session.started', ['presentation']],
    ['session.ended', ['presentation', 'competition']],
  ];
  for (const [type, expected] of cases) {
    const timers = new FakeTimers();
    const calls: ClassroomRefreshPath[] = [];
    const scheduler = new ClassroomRefreshScheduler({
      timers,
      run: (path) => {
        calls.push(path);
      },
    });
    scheduler.ingest(streamMessage(type, { ordinal: 1 }));
    timers.advance(REFRESH_DEBOUNCE_MS);
    await settle();
    assert.deepEqual(calls, expected, type + ' must refresh only ' + expected.join('+'));
    scheduler.dispose();
  }
  for (const ignored of ['presence.count', 'snapshot', 'unknown.event']) {
    const timers = new FakeTimers();
    const calls: ClassroomRefreshPath[] = [];
    const scheduler = new ClassroomRefreshScheduler({
      timers,
      run: (path) => {
        calls.push(path);
      },
    });
    assert.deepEqual([...scheduler.ingest(streamMessage(ignored))], [], ignored);
    timers.advance(5000);
    await settle();
    assert.deepEqual(calls, [], ignored + ' must not schedule any request');
    scheduler.dispose();
  }
});

test('lowercase envelope routes through the same single path', async () => {
  const timers = new FakeTimers();
  const calls: ClassroomRefreshPath[] = [];
  const scheduler = new ClassroomRefreshScheduler({
    timers,
    run: (path) => {
      calls.push(path);
    },
  });
  scheduler.ingest(JSON.stringify({ type: 'poll.updated', data: { pollId: 'p1' } }));
  timers.advance(REFRESH_DEBOUNCE_MS);
  await settle();
  assert.deepEqual(calls, ['poll']);
  scheduler.dispose();
});

test('40 rapid response.updated messages collapse into one aggregate-only cycle', async () => {
  const timers = new FakeTimers();
  const calls: ClassroomRefreshPath[] = [];
  const scheduler = new ClassroomRefreshScheduler({
    timers,
    run: (path) => {
      calls.push(path);
    },
  });
  for (let i = 0; i < 40; i += 1) scheduler.ingest(streamMessage('response.updated', { ordinal: i }));
  assert.deepEqual(calls, [], 'no request before the coalescing window closes');
  timers.advance(REFRESH_DEBOUNCE_MS - 1);
  await settle();
  assert.deepEqual(calls, [], 'still inside the 280ms window');
  timers.advance(1);
  await settle();
  assert.deepEqual(calls, ['aggregate'], 'one cycle = exactly aggregate');
  timers.advance(5000);
  await settle();
  assert.deepEqual(calls, ['aggregate'], 'no follow-up cycle without new events');
  scheduler.dispose();
});

test('events arriving during an in-flight refresh queue at most one trailing cycle', async () => {
  const timers = new FakeTimers();
  const calls: ClassroomRefreshPath[] = [];
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const scheduler = new ClassroomRefreshScheduler({
    timers,
    run: async (path) => {
      calls.push(path);
      if (calls.length <= 1) await gate;
    },
  });
  scheduler.ingest(streamMessage('response.updated'));
  timers.advance(REFRESH_DEBOUNCE_MS);
  await settle();
  assert.deepEqual(calls, ['aggregate'], 'first cycle is in flight');

  for (let i = 0; i < 25; i += 1) scheduler.ingest(streamMessage('response.updated', { ordinal: i }));
  assert.equal(timers.pending, 0, 'no new debounce timer while both paths are in flight');
  assert.deepEqual(calls, ['aggregate'], 'in-flight guard prevents parallel cycles');

  release();
  await settle();
  await settle();
  assert.equal(timers.pending, 1, 'one trailing timer per in-flight path');

  timers.advance(REFRESH_DEBOUNCE_MS);
  await settle();
  assert.deepEqual(
    calls,
    ['aggregate', 'aggregate'],
    'exactly one trailing cycle, never 25',
  );

  timers.advance(10000);
  await settle();
  assert.deepEqual(
    calls,
    ['aggregate', 'aggregate'],
    'no further cycle after the trailing one',
  );
  scheduler.dispose();
});

test('runNow skips the debounce window for imperative action refreshes without dropping queued events', async () => {
  const timers = new FakeTimers();
  const calls: ClassroomRefreshPath[] = [];
  const scheduler = new ClassroomRefreshScheduler({
    timers,
    run: (path) => {
      calls.push(path);
    },
  });
  scheduler.ingest(streamMessage('whiteboard.updated'));
  await scheduler.runNow(['presentation']);
  assert.deepEqual(calls, ['presentation'], 'imperative refresh runs immediately');
  timers.advance(REFRESH_DEBOUNCE_MS);
  await settle();
  assert.deepEqual(calls, ['presentation', 'whiteboard'], 'queued event still flushes once');
  scheduler.dispose();
});

test('dispose aborts the in-flight signal and suppresses pending and trailing work', async () => {
  const timers = new FakeTimers();
  const calls: ClassroomRefreshPath[] = [];
  let captured: AbortSignal | undefined;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const scheduler = new ClassroomRefreshScheduler({
    timers,
    run: async (path, signal) => {
      calls.push(path);
      captured = signal;
      await gate;
    },
  });
  scheduler.ingest(streamMessage('hand.raised'));
  timers.advance(REFRESH_DEBOUNCE_MS);
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(captured?.aborted, false);

  scheduler.dispose();
  assert.equal(captured?.aborted, true, 'dispose aborts the in-flight request signal');
  scheduler.ingest(streamMessage('hand.raised'));
  timers.advance(5000);
  await settle();
  assert.equal(timers.pending, 0, 'no debounce timer survives dispose');
  release();
  await settle();
  assert.equal(calls.length, 1, 'no trailing run after dispose');
});

test('reconnect backoff is exponential, capped, and jittered downward', () => {
  assert.equal(reconnectDelay(0, () => 1), RECONNECT_BASE_MS);
  assert.equal(reconnectDelay(1, () => 1), 2000);
  assert.equal(reconnectDelay(2, () => 1), 4000);
  assert.equal(reconnectDelay(3, () => 1), 8000);
  assert.equal(reconnectDelay(10, () => 1), RECONNECT_CAP_MS);
  assert.equal(reconnectDelay(30, () => 1), RECONNECT_CAP_MS, 'exponent is capped');

  // Jitter stays inside [75%, 100%] of the capped delay and never exceeds the cap.
  assert.equal(reconnectDelay(3, () => 0), 6000);
  assert.equal(reconnectDelay(10, () => 0), 11250);
  assert.notEqual(reconnectDelay(3, () => 0.1), reconnectDelay(3, () => 0.9), 'random source changes the delay');
  for (let attempt = 0; attempt <= 20; attempt += 1) {
    for (const sample of [0, 0.25, 0.5, 0.75, 1]) {
      const delay = reconnectDelay(attempt, () => sample);
      const exponential = Math.min(RECONNECT_CAP_MS, RECONNECT_BASE_MS * 2 ** attempt);
      assert.ok(delay <= exponential, 'attempt ' + attempt + ' delay ' + delay + ' exceeds cap');
      assert.ok(delay >= Math.floor(exponential * 0.75), 'attempt ' + attempt + ' delay ' + delay + ' below jitter floor');
    }
  }
  assert.ok(reconnectDelay(4, Math.random) >= 0, 'default random source is usable');
});

test('ReconnectBackoff grows per failure and resets to the base delay after a successful open', () => {
  const backoff = new ReconnectBackoff(() => 1);
  assert.equal(backoff.next(), 1000);
  assert.equal(backoff.next(), 2000);
  assert.equal(backoff.next(), 4000);
  assert.equal(backoff.attempts, 3);

  backoff.reset();
  assert.equal(backoff.attempts, 0);
  assert.equal(backoff.next(), 1000, 'first reconnect after open uses the base delay again');

  for (let i = 0; i < 20; i += 1) backoff.next();
  assert.equal(backoff.next(), RECONNECT_CAP_MS, 'repeated failures stay capped');
});

test('FULL_REFRESH_PATHS keeps the six-request safety refresh and excludes event-only aggregate', () => {
  assert.deepEqual([...FULL_REFRESH_PATHS], [
    'presentation',
    'whiteboard',
    'poll',
    'hands',
    'attendance',
    'competition',
  ]);
});


// ---------------------------------------------------------------------------
// Endpoint-level behaviour: the pure executor is injected with a fake API so
// each routed path is proven to call only the endpoint it owns.
// ---------------------------------------------------------------------------

type FakePresentation = {
  sessionId: string;
  status: 'live' | 'ended';
  publishedMode: 'single';
  activeBatchId: string;
  activeQuestionOrdinal: number | null;
  questions: never[];
  aggregate: {
    sessionId: string;
    status: 'live';
    activeBatchId: string;
    activeQuestionOrdinal: number | null;
    joinedCount: number;
    questions: never[];
  };
  challenge: null;
};

function livePresentation(sessionId = 'session-1'): FakePresentation {
  return {
    sessionId,
    status: 'live',
    publishedMode: 'single',
    activeBatchId: 'batch-1',
    activeQuestionOrdinal: 1,
    questions: [],
    aggregate: {
      sessionId,
      status: 'live',
      activeBatchId: 'batch-1',
      activeQuestionOrdinal: 1,
      joinedCount: 2,
      questions: [],
    },
    challenge: null,
  };
}

function createExecutorHarness(epoch = 5) {
  const calls: string[] = [];
  const whiteboardApplies: Array<{ sessionId: string; wbSeq: number; theme: string }> = [];
  const state = {
    presentation: livePresentation() as FakePresentation | null,
    session: { id: 'session-1', status: 'live', activeBatchId: 'batch-1', activeQuestionOrdinal: 1 } as
      | Record<string, unknown>
      | null,
    activePoll: null as unknown,
    raisedHands: [] as string[],
    attendance: null as unknown,
    competition: null as unknown,
  };
  const scopeEpoch = { current: epoch };
  const sessionRef = { current: state.session as never };
  const api: ClassroomRefreshApi = {
    aggregate: async (sessionId: string) => {
      calls.push('aggregate');
      return { aggregate: { ...livePresentation(sessionId).aggregate, joinedCount: 9 } };
    },
    presentation: async (sessionId: string) => {
      calls.push('presentation');
      return { presentation: livePresentation(sessionId) };
    },
    getWhiteboard: async (sessionId: string) => {
      calls.push('getWhiteboard');
      return {
        whiteboard: {
          sessionId,
          theme: 'math_grid',
          elements: [],
          revision: 1,
          updatedBy: 'teacher-1',
          updatedAt: null,
        },
      };
    },
    activePoll: async () => {
      calls.push('activePoll');
      return { poll: null };
    },
    handRaises: async () => {
      calls.push('handRaises');
      return { raisedHands: [], rows: [], myHandRaised: false };
    },
    attendanceSnapshot: async (sessionId: string) => {
      calls.push('attendanceSnapshot');
      return {
        attendance: {
          sessionId,
          expected: 1,
          joined: 1,
          present: 1,
          late: 0,
          absent: 0,
          excused: 0,
          rows: [{studentId:'student-1',studentName:'طالب اختبار',joinedAt:'2026-09-28T09:00:00Z',joinedMethod:'pin',attendanceStatus:'present',attendanceOverriddenBy:'',attendanceOverriddenAt:null}],
        },
      };
    },
    competition: async () => {
      calls.push('competition');
      return {
        competition: {
          state: {
            sessionId: 'session-1',
            activeBatchId: 'batch-1',
            competitionEnabled: true,
            challengeDurationSeconds: 60,
            timerStartedAt: null,
            timerEndsAt: null,
            expired: false,
            serverNow: '2026-12-19T00:00:00Z',
          },
          participantCount: 0,
          leaderboard: [],
          podium: [],
          scoring: { correctAnswerPoints: 0, speedBonus: false },
        },
      };
    },
  } as unknown as ClassroomRefreshApi;

  const executor = createClassroomRefreshExecutor({
    api,
    scopeEpoch,
    sessionRef,
    getWbDirtySeq: () => 3,
    applyRemoteWhiteboard: (_epoch, sessionId, wbSeq, _elements, theme) => {
      whiteboardApplies.push({ sessionId, wbSeq, theme });
    },
    setPresentation: (value) => {
      state.presentation =
        typeof value === 'function' ? value(state.presentation as never) : (value as never);
    },
    setSession: (value) => {
      state.session =
        typeof value === 'function'
          ? (value(state.session as never) as never)
          : (value as never);
      sessionRef.current = state.session as never;
    },
    setActivePoll: (value) => {
      state.activePoll = typeof value === 'function' ? (value as never)(null) : value;
    },
    setRaisedHands: (value) => {
      state.raisedHands = typeof value === 'function' ? value(state.raisedHands) : value;
    },
    setAttendance: (value) => {
      state.attendance = value;
    },
    setCompetition: (value) => {
      state.competition = value;
    },
  });

  return { calls, whiteboardApplies, state, scopeEpoch, sessionRef, executor, api };
}

test('each event type calls only the endpoints owned by its own path (no cross-path requests)', async () => {
  const cases: Array<[string, string[]]> = [
    ['response.updated', ['aggregate']],
    ['whiteboard.updated', ['getWhiteboard']],
    ['poll.opened', ['activePoll']],
    ['poll.updated', ['activePoll']],
    ['poll.closed', ['activePoll']],
    ['hand.raised', ['handRaises']],
    ['hand.lowered', ['handRaises']],
    ['participant.joined', ['attendanceSnapshot']],
    ['attendance.updated', ['attendanceSnapshot']],
    ['competition.updated', ['competition']],
    ['question.published', ['presentation', 'competition']],
    ['question.revealed', ['presentation']],
    ['batch.appended', ['presentation']],
    ['batch.ended', ['presentation', 'competition']],
    ['session.started', ['presentation']],
    ['session.ended', ['presentation', 'competition']],
  ];
  for (const [type, endpoints] of cases) {
    const timers = new FakeTimers();
    const harness = createExecutorHarness();
    const scheduler = new ClassroomRefreshScheduler({
      timers,
      run: (path, signal) =>
        harness.executor('session-1', harness.scopeEpoch.current, path, signal),
    });
    scheduler.ingest(streamMessage(type, { ordinal: 1 }));
    timers.advance(REFRESH_DEBOUNCE_MS);
    await settle();
    assert.deepEqual(harness.calls, endpoints, type + ' endpoints');
    scheduler.dispose();
  }
  for (const ignored of ['presence.count', 'snapshot', 'unknown.event']) {
    const timers = new FakeTimers();
    const harness = createExecutorHarness();
    const scheduler = new ClassroomRefreshScheduler({
      timers,
      run: (path, signal) =>
        harness.executor('session-1', harness.scopeEpoch.current, path, signal),
    });
    scheduler.ingest(streamMessage(ignored));
    timers.advance(REFRESH_DEBOUNCE_MS);
    await settle();
    assert.deepEqual(harness.calls, [], ignored + ' must call no endpoint');
    scheduler.dispose();
  }
});

test('40 rapid response.updated events make exactly one aggregate without presentation request', async () => {
  const timers = new FakeTimers();
  const harness = createExecutorHarness();
  const scheduler = new ClassroomRefreshScheduler({
    timers,
    run: (path, signal) => harness.executor('session-1', harness.scopeEpoch.current, path, signal),
  });
  for (let i = 0; i < 40; i += 1) {
    scheduler.ingest(streamMessage('response.updated', { ordinal: i }));
  }
  timers.advance(REFRESH_DEBOUNCE_MS);
  await settle();
  assert.deepEqual(harness.calls, ['aggregate']);
  assert.equal(harness.calls.filter((x) => x === 'presentation').length, 0, 'no duplicate presentation request');
  assert.equal(harness.calls.filter((x) => x === 'aggregate').length, 1, 'one aggregate request');
  assert.equal(harness.calls.includes('getWhiteboard'), false, 'no whiteboard request');
  assert.equal(harness.calls.includes('activePoll'), false, 'no activePoll request');
  assert.equal(harness.calls.includes('handRaises'), false, 'no handRaises request');
  assert.equal(harness.calls.includes('attendanceSnapshot'), false, 'no attendanceSnapshot request');
  assert.equal(harness.calls.includes('competition'), false, 'no competition request');
  scheduler.dispose();
});

test('aggregate path merges into the current presentation without touching other fields', async () => {
  const harness = createExecutorHarness();
  harness.state.presentation = {
    ...livePresentation(),
    aggregate: { ...livePresentation().aggregate, joinedCount: 1 },
  };
  await harness.executor('session-1', harness.scopeEpoch.current, 'aggregate', new AbortController().signal);
  assert.deepEqual(harness.calls, ['aggregate']);
  assert.equal(harness.state.presentation?.aggregate.joinedCount, 9, 'fresh aggregate applied');
  assert.equal(harness.state.presentation?.activeQuestionOrdinal, 1, 'other presentation fields intact');
});

test('whiteboard path applies the remote whiteboard with the captured dirty sequence', async () => {
  const harness = createExecutorHarness();
  await harness.executor('session-1', harness.scopeEpoch.current, 'whiteboard', new AbortController().signal);
  assert.deepEqual(harness.calls, ['getWhiteboard']);
  assert.deepEqual(harness.whiteboardApplies, [
    { sessionId: 'session-1', wbSeq: 3, theme: 'math_grid' },
  ]);
});

test('presentation path syncs session status, active batch and active ordinal', async () => {
  const harness = createExecutorHarness();
  harness.state.presentation = null;
  await harness.executor('session-1', harness.scopeEpoch.current, 'presentation', new AbortController().signal);
  assert.deepEqual(harness.calls, ['presentation']);
  assert.equal(harness.state.session?.status, 'live');
  assert.equal(harness.state.session?.activeBatchId, 'batch-1');
  assert.equal(harness.state.session?.activeQuestionOrdinal, 1);
  assert.equal(harness.state.presentation?.sessionId, 'session-1');
});


test('attendance path also keeps the header joined count in sync without a presentation fetch', async () => {
  const harness = createExecutorHarness();
  assert.equal(harness.state.presentation?.aggregate.joinedCount, 2);
  await harness.executor('session-1', harness.scopeEpoch.current, 'attendance', new AbortController().signal);
  assert.deepEqual(harness.calls, ['attendanceSnapshot']);
  assert.equal((harness.state.attendance as { joined: number }).joined, 1);
  assert.equal(harness.state.presentation?.aggregate.joinedCount, 1, 'joined count follows the attendance snapshot');
  assert.equal(harness.state.presentation?.activeQuestionOrdinal, 1, 'other presentation fields intact');
});

test('competition path mirrors the fresh state into presentation.challenge so competition.updated updates the challenge', async () => {
  const harness = createExecutorHarness();
  harness.state.presentation = { ...livePresentation(), challenge: null };
  await harness.executor('session-1', harness.scopeEpoch.current, 'competition', new AbortController().signal);
  assert.deepEqual(harness.calls, ['competition']);
  const competition = harness.state.competition as { state: { competitionEnabled: boolean } };
  assert.equal(competition.state.competitionEnabled, true);
  assert.equal(harness.state.presentation?.challenge?.competitionEnabled, true);
  assert.equal(harness.state.presentation?.challenge?.challengeDurationSeconds, 60);
});

test('executor drops stale-epoch and aborted refreshes without calling the API or writing state', async () => {
  const harness = createExecutorHarness(5);
  const initialPresentation = harness.state.presentation;

  harness.scopeEpoch.current = 6;
  await harness.executor('session-1', 5, 'presentation', new AbortController().signal);
  assert.deepEqual(harness.calls, [], 'stale epoch must not issue a request');
  assert.equal(harness.state.presentation, initialPresentation);

  harness.scopeEpoch.current = 7;
  const aborted = new AbortController();
  aborted.abort();
  await harness.executor('session-1', 7, 'presentation', aborted.signal);
  assert.deepEqual(harness.calls, [], 'aborted signal must not issue a request');

  const inFlight = new AbortController();
  const pending = harness.executor('session-1', 7, 'aggregate', inFlight.signal);
  inFlight.abort();
  await pending;
  assert.deepEqual(harness.calls, ['aggregate'], 'the in-flight request was started once');
  assert.equal(harness.state.presentation, initialPresentation, 'no write after the signal aborted');

  harness.state.session = null;
  harness.sessionRef.current = null;
  await harness.executor('session-1', 7, 'hands', new AbortController().signal);
  assert.deepEqual(harness.calls, ['aggregate'], 'a switched session id blocks the request');
});

test('a delayed aggregate cannot overwrite another question presentation', async () => {
  const h = createExecutorHarness();
  h.state.presentation = { ...livePresentation(), activeQuestionOrdinal: 7, aggregate: { ...livePresentation().aggregate, joinedCount: 3 } };
  await h.executor('session-1', h.scopeEpoch.current, 'aggregate', new AbortController().signal);
  assert.equal(h.state.presentation.aggregate.joinedCount, 3);
  assert.equal(h.state.presentation.activeQuestionOrdinal, 7);
});

test('attendance accepts actual zero and complete named rows, rejects stale or inconsistent data',()=>{
 const zero={sessionId:'session-1',expected:0,joined:0,present:0,late:0,absent:0,excused:0,rows:[]};
 assert.equal(validAttendanceSnapshot(zero,'session-1'),true);
 assert.equal(validAttendanceSnapshot(undefined,'session-1'),false);
 assert.equal(validAttendanceSnapshot({...zero,sessionId:'other'},'session-1'),false);
 assert.equal(validAttendanceSnapshot({...zero,expected:1},'session-1'),false);
 const row={studentId:'student-121',studentName:'اسم طالب',joinedAt:null,joinedMethod:'',attendanceStatus:'absent' as const,attendanceOverriddenBy:'',attendanceOverriddenAt:null};
 const one={...zero,expected:1,absent:1,rows:[row]};
 assert.equal(validAttendanceSnapshot(one,'session-1'),true);
 assert.equal(validAttendanceSnapshot({...one,absent:0},'session-1'),false);
 assert.equal(validAttendanceSnapshot({...one,expected:2,absent:2,rows:[row,row]},'session-1'),false);
 assert.equal(validAttendanceSnapshot({...one,rows:[{...row,studentName:42}]} as never,'session-1'),false);
});
test('attendance failure or wrong session clears current rows without extra requests',async()=>{
 const harness=createExecutorHarness();
 const signal=new AbortController().signal;
 await harness.executor('session-1',harness.scopeEpoch.current,'attendance',signal);
 assert.notEqual(harness.state.attendance,null);
 const actual=harness.api.attendanceSnapshot;
 harness.api.attendanceSnapshot=()=>actual('wrong-session');
 await harness.executor('session-1',harness.scopeEpoch.current,'attendance',signal);
 assert.equal(harness.state.attendance,null);
 harness.api.attendanceSnapshot=actual;
 await harness.executor('session-1',harness.scopeEpoch.current,'attendance',signal);
 harness.api.attendanceSnapshot=async()=>{throw new Error('service unavailable')};
 await assert.rejects(harness.executor('session-1',harness.scopeEpoch.current,'attendance',signal),/service unavailable/);
 assert.equal(harness.state.attendance,null);
 assert.deepEqual(harness.calls,['attendanceSnapshot','attendanceSnapshot','attendanceSnapshot']);
});
