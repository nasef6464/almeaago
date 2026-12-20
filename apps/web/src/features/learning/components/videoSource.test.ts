import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveVideoSource } from './videoSource.ts';

test('lesson video sources normalize supported share links for the player', () => {
  for (const link of ['youtu.be/abcDE1234_-', 'https://youtube.com/watch?v=abcDE1234_-']) {
    assert.deepEqual(resolveVideoSource(link), { kind: 'youtube', id: 'abcDE1234_-' });
  }
  assert.deepEqual(resolveVideoSource('https://vimeo.com/12345'), {
    kind: 'vimeo', url: 'https://player.vimeo.com/video/12345',
  });
  assert.deepEqual(resolveVideoSource('https://drive.google.com/open?id=lesson_1'), {
    kind: 'drive', url: 'https://drive.google.com/file/d/lesson_1/preview',
  });
  assert.deepEqual(resolveVideoSource('https://www.dropbox.com/s/lesson.mp4?dl=0'), {
    kind: 'file', url: 'https://www.dropbox.com/s/lesson.mp4?raw=1',
  });
});

test('direct media preserves query parameters and invalid sources fail closed', () => {
  const url = 'https://cdn.example.test/lesson.mp4?start=5&end=20';
  assert.deepEqual(resolveVideoSource(url), { kind: 'file', url });
  for (const invalid of ['', 'https://youtu.be/short', 'ftp://example.test/a', '//example.test/a']) {
    assert.equal(resolveVideoSource(invalid), null);
  }
});
