import assert from 'node:assert/strict';
import test from 'node:test';
import {resolvePassiveVideoSource} from './passiveVideoSource.ts';
const trailer={mode:'trailer'} as const;
const owner=(declaredSource:string)=>({mode:'owner',declaredSource} as const);
const direct='https://media.example.invalid/course.webm?X-Amz-Signature=A%2BB%3D&part=1&part=2';
const youtube='https://youtube.com/shorts/abcDE1234_-';
const vimeo='https://vimeo.com/12345';

test('passive trailer keeps direct native autoplay and recognized YouTube iframe only',()=>{
  assert.deepEqual(resolvePassiveVideoSource(direct,trailer),{kind:'native',url:direct,autoPlay:true});
  assert.deepEqual(resolvePassiveVideoSource(youtube,trailer),{kind:'iframe',provider:'youtube',url:'https://www.youtube.com/embed/abcDE1234_-'});
  for(const unsupported of [vimeo,'https://drive.google.com/file/d/file1/view','javascript:alert(1)','https://youtube.com/watch?v=short']){
    assert.equal(resolvePassiveVideoSource(unsupported,trailer),null);
  }
});
test('owner uses existing declared source policy and passive metadata preload, no provider expansion',()=>{
  assert.deepEqual(resolvePassiveVideoSource(direct,owner('upload')),{kind:'native',url:direct,autoPlay:false,preload:'metadata'});
  assert.deepEqual(resolvePassiveVideoSource(vimeo,owner('vimeo')),{kind:'iframe',provider:'vimeo',url:'https://player.vimeo.com/video/12345'});
  assert.equal(resolvePassiveVideoSource(youtube,owner('upload')),null);
  assert.equal(resolvePassiveVideoSource(direct,owner('youtube')),null);
  assert.equal(resolvePassiveVideoSource('https://drive.google.com/file/d/file1/view',owner('')),null);
  assert.equal(resolvePassiveVideoSource('https://vimeo.com.example.invalid/12345',owner('vimeo')),null);
  assert.deepEqual(resolvePassiveVideoSource(direct,owner('')),{kind:'native',url:direct,autoPlay:false,preload:'metadata'});
});

test('existing recognized embed links preserve only bounded intended playback parameters',()=>{
 const input='https://www.youtube.com/embed/abcDE1234_-?start=12&end=90&autoplay=1&origin=https%3A%2F%2Fexample.invalid&enablejsapi=1';
 const expected='https://www.youtube.com/embed/abcDE1234_-?start=12&end=90&autoplay=1';
 assert.equal(resolvePassiveVideoSource('https://youtube.com/embed/abcDE1234_-?v=DIFFERENT11&start=2',trailer)?.url,'https://www.youtube.com/embed/abcDE1234_-?start=2');
 for(const context of [trailer,owner('youtube')]){
   assert.deepEqual(resolvePassiveVideoSource(input,context),{kind:'iframe',provider:'youtube',url:expected});
 }
 assert.deepEqual(resolvePassiveVideoSource('https://youtube.com/embed/abcDE1234_-?start=0&end=86400&autoplay=0',trailer),{kind:'iframe',provider:'youtube',url:'https://www.youtube.com/embed/abcDE1234_-?start=0&end=86400&autoplay=0'});
 assert.deepEqual(resolvePassiveVideoSource('https://youtube.com/embed/abcDE1234_-?start=-1&end=86401&autoplay=1&autoplay=0',trailer),{kind:'iframe',provider:'youtube',url:'https://www.youtube.com/embed/abcDE1234_-'});
 assert.deepEqual(resolvePassiveVideoSource('https://youtube.com/watch?v=abcDE1234_-&autoplay=1&start=15',trailer),{kind:'iframe',provider:'youtube',url:'https://www.youtube.com/embed/abcDE1234_-'});
 assert.deepEqual(resolvePassiveVideoSource('https://www.youtube-nocookie.com/embed/abcDE1234_-?start=9',owner('youtube')),{kind:'iframe',provider:'youtube',url:'https://www.youtube-nocookie.com/embed/abcDE1234_-?start=9'});
});

test('Vimeo public numeric embedding does not copy private hashes or credentials',()=>{
 assert.deepEqual(resolvePassiveVideoSource('https://vimeo.com/12345/private-hash?h=private-token',owner('vimeo')),{kind:'iframe',provider:'vimeo',url:'https://player.vimeo.com/video/12345'});
 assert.equal(resolvePassiveVideoSource('https://user:pass@vimeo.com/12345',owner('vimeo')),null);
});
