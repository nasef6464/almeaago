import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveQuestionPreviewMedia } from './questionMedia.ts';

const raw='https://example.invalid/reference.png';
const canonical='https://example.invalid/current.webp';

test('staff preview extracts the old raw URL and keeps meaningful surrounding text', () => {
  assert.deepEqual(resolveQuestionPreviewMedia(raw),{displayText:'',resolvedImage:raw});
  assert.deepEqual(resolveQuestionPreviewMedia('النص <img src="'+raw+'">'),{displayText:'النص',resolvedImage:raw});
  assert.deepEqual(resolveQuestionPreviewMedia('النص ![رسم]('+raw+')'),{displayText:'النص',resolvedImage:raw});
});

test('staff preview preserves an explicit URL or asset over legacy duplicates',()=>{
  assert.deepEqual(resolveQuestionPreviewMedia('النص <img src="'+raw+'">',canonical,'asset-id'),{displayText:'النص',resolvedImage:canonical});
  assert.deepEqual(resolveQuestionPreviewMedia('image:'+raw,'','asset-id'),{displayText:'',resolvedImage:''});
  assert.deepEqual(resolveQuestionPreviewMedia('النص <img src="'+canonical+'">',canonical),{displayText:'النص',resolvedImage:canonical});
});

test('staff preview rejects non-image schemes and permits only canonical relative media paths',()=>{
  for(const unsafe of ['javascript:alert(1)','data:text/html,example','data:text/html;utf8,example','data:image/png;utf8,example','//example.invalid/figure.png','/api/v1/auth/logout','https://user:secret@example.invalid/image.png']){
    assert.equal(resolveQuestionPreviewMedia('image:'+unsafe).resolvedImage,'');
    assert.equal(resolveQuestionPreviewMedia('',unsafe).resolvedImage,'');
  }
  const privateFigure='/api/v1/media/question-figures/00000000-0000-0000-0000-000000000001';
  assert.equal(resolveQuestionPreviewMedia('text',privateFigure).resolvedImage,privateFigure);
  assert.equal(resolveQuestionPreviewMedia('text','data:image/svg+xml,%3Csvg/%3E').resolvedImage,'data:image/svg+xml,%3Csvg/%3E');
});

test('staff preview preserves legacy SVG-only utf8 image source',()=>{
  const legacy='data:image/svg+xml;utf8,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E';
  assert.equal(resolveQuestionPreviewMedia('text',legacy,'legacy-asset').resolvedImage,legacy);
});
