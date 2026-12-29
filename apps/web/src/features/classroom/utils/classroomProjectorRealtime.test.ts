import test from 'node:test';
import assert from 'node:assert/strict';
import { ClassroomRefreshScheduler } from './classroomTeacherRealtime.ts';
import { projectorRefreshPaths, projectorSafetyPaths, projectorTerminal, type ProjectorMode } from './classroomProjectorRealtime.ts';

test('progress is completion-only; a question answer does not reload a whiteboard or lobby', () => {
  for (const mode of ['progress', 'question', 'whiteboard', 'lobby'] as ProjectorMode[]) {
    assert.deepEqual(projectorRefreshPaths(mode, 'presence.count'), []);
    assert.deepEqual(projectorRefreshPaths(mode, 'snapshot'), []);
    assert.deepEqual(projectorRefreshPaths(mode, 'hand.raised'), []);
    assert.deepEqual(projectorRefreshPaths(mode, 'unknown'), []);
  }
  assert.deepEqual(projectorRefreshPaths('progress', 'response.updated'), ['presentation']);
  assert.deepEqual(projectorRefreshPaths('question', 'response.updated'), ['aggregate']);
  assert.deepEqual(projectorRefreshPaths('whiteboard', 'response.updated'), []);
  assert.deepEqual(projectorRefreshPaths('lobby', 'response.updated'), []);
  assert.deepEqual(projectorRefreshPaths('whiteboard', 'whiteboard.updated'), ['whiteboard']);
  assert.deepEqual(projectorRefreshPaths('question', 'poll.updated'), ['poll']);
  assert.deepEqual(projectorRefreshPaths('question', 'question.revealed'), ['presentation']);
  assert.deepEqual(projectorRefreshPaths('question', 'competition.updated'), ['presentation']);
  assert.deepEqual(projectorSafetyPaths('progress'), ['presentation']);
  assert.deepEqual(projectorSafetyPaths('question'), ['presentation', 'poll']);
  assert.deepEqual(projectorSafetyPaths('whiteboard'), ['presentation', 'whiteboard']);
  assert.deepEqual(projectorSafetyPaths('lobby'), ['presentation']);
  assert.equal(projectorTerminal('ended'), true);
  assert.equal(projectorTerminal('archived'), true);
  assert.equal(projectorTerminal('live'), false);
});

test('40 answer events and unrelated messages coalesce to one compact request per applicable mode', async () => {
  for (const mode of ['progress', 'question', 'whiteboard', 'lobby'] as ProjectorMode[]) {
    const calls: string[] = [];
    const timers = new Map<number, () => void>();
    let next = 0;
    const scheduler = new ClassroomRefreshScheduler({
      timers: { setTimeout(fn) { timers.set(++next, fn); return next; }, clearTimeout(id) { timers.delete(id as number); } },
      run(path) { calls.push(path); }
    });
    for (let i = 0; i < 40; i++) {
      scheduler.schedule(projectorRefreshPaths(mode, 'response.updated'));
      scheduler.schedule(projectorRefreshPaths(mode, 'presence.count'));
      scheduler.schedule(projectorRefreshPaths(mode, 'hand.raised'));
    }
    for (const [key, fn] of timers) { timers.delete(key); fn(); }
    await Promise.resolve();
    assert.deepEqual(calls, mode === 'progress' ? ['presentation'] : mode === 'question' ? ['aggregate'] : []);
    scheduler.schedule(projectorRefreshPaths(mode, 'question.published'));
    // A terminal event disposes queued and in-flight work before any new fetch.
    assert.equal(projectorTerminal('ended'), true);
    scheduler.dispose();
    assert.equal(timers.size, 0);
    scheduler.schedule(projectorSafetyPaths(mode));
    assert.equal(timers.size, 0);
  }
});
