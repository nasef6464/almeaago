import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearPublicBarcodeDraft,
  parsePublicBarcodeDraft,
  publicBarcodeDraftKey,
  readPublicBarcodeDraft,
  writePublicBarcodeDraft,
} from './publicBarcodeDraft.ts';

const questions = [
  { id: 'q1', options: [{ index: 0 }, { index: 1 }] },
  { id: 'q2', options: [{ index: 0 }, { index: 1 }, { index: 2 }] },
];

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  };
}

test('barcode draft survives a page refresh for the same code and attempt', () => {
  const storage = fakeStorage();
  const draft = { answers: { q1: 1, q2: 2 }, name: 'طالب', school: 'مدرسة', classroom: '1/أ', contact: '', startedAtMs: 1700000000000 };
  writePublicBarcodeDraft(storage, 'CODE-1', 'attempt-1', draft);
  assert.deepEqual(readPublicBarcodeDraft(storage, 'CODE-1', 'attempt-1', questions), draft);
  // A different attempt (new sitting) must not inherit the old answers.
  assert.equal(readPublicBarcodeDraft(storage, 'CODE-1', 'attempt-2', questions), null);
  assert.equal(readPublicBarcodeDraft(storage, 'CODE-2', 'attempt-1', questions), null);
  clearPublicBarcodeDraft(storage, 'CODE-1', 'attempt-1');
  assert.equal(readPublicBarcodeDraft(storage, 'CODE-1', 'attempt-1', questions), null);
  assert.equal(storage.map.size, 0);
});

test('barcode draft key is scoped and unambiguous', () => {
  assert.notEqual(publicBarcodeDraftKey('a:b', 'c'), publicBarcodeDraftKey('a', 'b:c'));
});

test('corrupt or stale barcode draft entries are dropped, valid ones kept', () => {
  const raw = JSON.stringify({
    answers: { q1: 1, q2: 9, ghost: 0, q3: 'x' },
    name: 'طالب', school: 42, classroom: 'فصل', contact: null,
  });
  assert.deepEqual(parsePublicBarcodeDraft(raw, questions), {
    answers: { q1: 1 }, name: 'طالب', school: '', classroom: 'فصل', contact: '', startedAtMs: 0,
  });
  assert.equal(parsePublicBarcodeDraft('not-json', questions), null);
  assert.equal(parsePublicBarcodeDraft(null, questions), null);
  assert.equal(parsePublicBarcodeDraft('[]', questions), null);
  // Nothing answered and no identity typed: no draft worth restoring.
  assert.equal(parsePublicBarcodeDraft(JSON.stringify({ answers: {}, name: '', school: '', classroom: '', contact: '' }), questions), null);
});

test('barcode draft storage failures never break the attempt', () => {
  const broken = {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('quota'); },
    removeItem: () => { throw new Error('denied'); },
  };
  assert.equal(readPublicBarcodeDraft(broken, 'C', 'a', questions), null);
  writePublicBarcodeDraft(broken, 'C', 'a', { answers: { q1: 0 }, name: '', school: '', classroom: '', contact: '', startedAtMs: 0 });
  clearPublicBarcodeDraft(broken, 'C', 'a');
});
