import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchBankSimilarityCandidates } from './questionImportBatchHelpers.ts';

const sample=(offset:number)=>({
  items:Array.from({length:100},(_,i)=>({questionId:'synthetic-'+(offset+i),questionCode:'SYNTH-'+(offset+i),dhash:'0000000000000000'})),
  totalQuestions:700,withDHashCount:650,missingDHashCount:50,scannedCount:offset+100,hasMore:true,nextOffset:offset+100,
});

test('a bounded similarity scan never fetches more than five pages',async()=>{
  const offsets:number[]=[];
  const client={getImportSimilarityCandidates:async(_path:string,_subject:string,limit=100,offset=0)=>{
    assert.equal(limit,100);offsets.push(offset);return sample(offset);
  }};
  const result=await fetchBankSimilarityCandidates(client,'path','subject');
  assert.deepEqual(offsets,[0,100,200,300,400]);
  assert.equal(result.items.length,500);assert.equal(result.meta?.hasMore,true);
});

test('aborted similarity read does not continue paging after an older response resolves',async()=>{
  const ctrl=new AbortController();let calls=0;
  const client={getImportSimilarityCandidates:async(_path:string,_subject:string,_limit=100,offset=0)=>{
    calls++;ctrl.abort();return sample(offset);
  }};
  await assert.rejects(fetchBankSimilarityCandidates(client,'path','subject',ctrl.signal),{name:'AbortError'});
  assert.equal(calls,1);
});

test('non-progress similarity cursor cannot produce a successful summary',async()=>{
  const client={getImportSimilarityCandidates:async()=>({...sample(0),nextOffset:0})};
  await assert.rejects(fetchBankSimilarityCandidates(client,'path','subject'));
});
