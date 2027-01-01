import assert from 'node:assert/strict';
import test from 'node:test';
import { checkQuestionAuthoringSave, prepareRevisionOptions } from './questionAuthoringSaveCheck.ts';

const sample={pathId:'p',subjectId:'s',text:'ما نتيجة $x^2$؟',options:[{text:'H₂O'}]};
test('duplicate warning uses one bounded scoped request, excludes self and cancellation prevents save',async()=>{
  let calls=0;
  const result=await checkQuestionAuthoringSave({version:sample,csrf:'token',excludeQuestionId:'q',isCurrent:()=>true,
    lookup:async(items,csrf,signal)=>{calls++;assert.deepEqual(items,[{pathId:'p',subjectId:'s',text:sample.text,excludeQuestionId:'q'}]);assert.equal(csrf,'token');assert.ok(signal instanceof AbortSignal);return {warnings:[{index:0,existing:true,withinBatch:false}]};},
    confirm:(message)=>{assert.match(message,/متكرر/);return false;}
  });
  assert.equal(calls,1);assert.equal(result.accepted,false);
});
test('unavailable duplicate search is not misreported as a successful check or a save blocker',async()=>{
  const result=await checkQuestionAuthoringSave({version:sample,csrf:'token',isCurrent:()=>true,lookup:async()=>{throw Error('service unavailable');},confirm:()=>{throw Error('no confirmation expected');}});
  assert.equal(result.accepted,true);assert.match(result.notice,/لم يكتمل/);
});
test('unchanged stem skips network; invalid math still warns; stale draft never confirms or writes',async()=>{
  let called=false;
  const invalid={...sample,text:'$\\frac{1}{$'};
  const r=await checkQuestionAuthoringSave({version:invalid,csrf:'token',checkStem:false,isCurrent:()=>true,lookup:async()=>{called=true;return {warnings:[]}},confirm:(text)=>{assert.match(text,/LaTeX/);return false;}});
  assert.equal(called,false);assert.equal(r.accepted,false);
  let current=true;
  const stale=await checkQuestionAuthoringSave({version:sample,csrf:'token',isCurrent:()=>current,lookup:async()=>{current=false;return {warnings:[{index:0,existing:true,withinBatch:false}]}},confirm:()=>{throw Error('stale draft should not confirm')}});
  assert.equal(stale.accepted,false);assert.match(stale.notice,/تغيّر/);
});
test('async dialog confirm: cancel prevents save, accept allows it',async()=>{
  const duplicate=async()=>({warnings:[{index:0,existing:true,withinBatch:false}]});
  const cancelled=await checkQuestionAuthoringSave({version:sample,csrf:'token',isCurrent:()=>true,lookup:duplicate,confirm:async()=>false});
  assert.equal(cancelled.accepted,false);
  const accepted=await checkQuestionAuthoringSave({version:sample,csrf:'token',isCurrent:()=>true,lookup:duplicate,confirm:async()=>true});
  assert.equal(accepted.accepted,true);
});
test('duplicate visible choices warn by name but never block (book exception)',async()=>{
  const version={...sample,options:[{text:'5'},{text:' 5 '}]};
  let message='';
  const r=await checkQuestionAuthoringSave({version,csrf:'token',checkStem:false,isCurrent:()=>true,lookup:async()=>({warnings:[]}),confirm:(m)=>{message=m;return true;}});
  assert.equal(r.accepted,true);assert.match(message,/اختياران ظاهران متطابقان/);
});
test('editing keeps figure-only options in place and rejects changed indexes', () => {
  const input = {
    isEssay:false, embedded:false, removeStem:false, text:'x',
    options:['', 'B'], optionAssetIds:['figure-a', ''], originalOptions:[{index:0},{index:1}],
  };
  assert.deepEqual(prepareRevisionOptions(input).nextOptions, [
    {text:'', assetId:'figure-a'}, {text:'B', assetId:''},
  ]);
  assert.ok(prepareRevisionOptions({...input,originalOptions:[{index:1},{index:0}]}).error);
  assert.ok(prepareRevisionOptions({...input,optionAssetIds:[]}).error);
  assert.ok(prepareRevisionOptions({...input,embedded:true,removeStem:true}).error);
});

test('Arabic text over the server byte limit is rejected before saving with a specific message',async()=>{
  // 10001 Arabic chars = 20002 UTF-8 bytes > 20000 server limit, while a
  // character-count check would pass it.
  const version={...sample,text:'س'.repeat(10001)};
  let called=false;
  const r=await checkQuestionAuthoringSave({version,csrf:'token',checkStem:false,isCurrent:()=>true,
    lookup:async()=>{called=true;return {warnings:[]}},confirm:()=>{throw Error('no confirmation expected');}});
  assert.equal(called,false);assert.equal(r.accepted,false);assert.match(r.notice,/نص السؤال أطول من الحد/);
  const option={...sample,options:[{text:'س'.repeat(10001)},{text:'ب'}]};
  const r2=await checkQuestionAuthoringSave({version:option,csrf:'token',checkStem:false,isCurrent:()=>true,
    lookup:async()=>({warnings:[]}),confirm:()=>{throw Error('no confirmation expected');}});
  assert.equal(r2.accepted,false);assert.match(r2.notice,/الخيار 1 أطول من الحد/);
});
