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

test('provider normalization uses recognized hosts, not provider-like domain substrings', () => {
  for (const host of ['cdn.youtube.com.example.invalid','notvimeo.com','dropbox.com.example.invalid']) {
    const url='https://'+host+'/video/12345?dl=0&v=abcDE1234_-';
    assert.deepEqual(resolveVideoSource(url),{kind:'file',url});
  }
  for (const url of ['https://vimeo.com/not-video','https://vimeo.com/123abc','https://drive.google.com/something','https://www.youtube.com/embed/bad']) {
    assert.equal(resolveVideoSource(url),null);
  }
});

test('recognized YouTube forms and signed native media query keep logical identifiers',()=>{
  for(const url of ['https://www.youtube.com/embed/abcDE1234_-','https://m.youtube.com/shorts/abcDE1234_-','https://youtube.com/live/abcDE1234_-','https://www.youtube-nocookie.com/embed/abcDE1234_-','https://youtu.be/abcDE1234_-?si=abc']){
    assert.deepEqual(resolveVideoSource(url),{kind:'youtube',id:'abcDE1234_-'});
  }
  const url='https://media.example.invalid/file.mp4?X-Amz-Credential=a%2Fb&X-Amz-Signature=A%2BB%3D&part=1&part=2';
  assert.deepEqual(resolveVideoSource(url),{kind:'file',url});
  assert.equal(resolveVideoSource('https://user:pass@media.example.invalid/file.mp4'),null);
});

test('editor local upload preview blob URLs play as files, other schemes fail closed',()=>{
  const blob='blob:https://almeaa.example.invalid/9f2c1d4e-0000-4000-8000-000000000001';
  assert.deepEqual(resolveVideoSource(blob),{kind:'file',url:blob});
  for(const invalid of ['blob:javascript:alert(1)','blob:','data:video/mp4;base64,AAAA','javascript:alert(1)']){
    assert.equal(resolveVideoSource(invalid),null);
  }
});
