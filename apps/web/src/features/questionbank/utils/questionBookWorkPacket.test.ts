import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBookWorkPacket, verifyBookSuggestion } from './questionBookWorkPacket.ts';
const base={
  sourcePdfSha256:'a'.repeat(64), pageCount:2, physicalPage:1,
  viewport:{width:400,height:400,scale:1.2,rotation:0},
  candidateRect:{x:10,y:10,w:350,h:100},
  scope:{pathId:'path-1',subjectId:'subject-1',taxonomySnapshot:'TAX-1',skillCodes:['ALG','GEOM']},
  spans:[
    {id:'s0',text:'Q1: ٢ + ٣ = ؟ ',rect:{x:20,y:20,w:100,h:12}},
    {id:'s1',text:'أ ٥',rect:{x:20,y:40,w:40,h:12}},
    {id:'s2',text:'ب ٦',rect:{x:20,y:60,w:40,h:12}},
  ],
};
test('work packet preserves exact span text and unknown answer/printed coordinates; identity is stable and byte scoped',async()=>{
  const p=await buildBookWorkPacket(base);
  assert.equal(p.spans[0].text,base.spans[0].text);
  assert.equal(p.unknown.correctOptionIndex,null);assert.equal(p.unknown.printedPageNumber,null);assert.equal(p.unknown.printedQuestionNumber,null);
  assert.equal((await buildBookWorkPacket(base)).packetId,p.packetId);
  assert.notEqual((await buildBookWorkPacket({...base,sourcePdfSha256:'b'.repeat(64)})).packetId,p.packetId);
});
test('reject scans, partial span, ambiguous column and rotated viewport',async()=>{
  for(const v of [
    {...base,spans:[]},
    {...base,spans:[...base.spans,{id:'cross',text:'cut',rect:{x:5,y:15,w:25,h:10}}]},
    {...base,spans:[...base.spans,{id:'column',text:'Q2: another',rect:{x:250,y:20,w:100,h:12}}]},
    {...base,viewport:{...base.viewport,rotation:90}},
  ]) await assert.rejects(buildBookWorkPacket(v));
});
test('suggestion requires original packet/source/scope and a complete nonduplicate span partition, no answer key',async()=>{
  const packet=await buildBookWorkPacket(base);
  const good={schemaVersion:1,kind:'almeaa-book-suggestion/v1',packetId:packet.packetId,sourcePdfSha256:packet.sourcePdfSha256,taxonomySnapshot:'TAX-1',model:'qwen2.5:7b',modelDigest:'b'.repeat(64),
    suggestion:{status:'suggested',stemSpanIds:['s0'],optionSpanIds:[['s1'],['s2']],skillCode:'ALG'}};
  assert.deepEqual(verifyBookSuggestion(packet,good),good.suggestion);
  for(const altered of [{...good,packetId:'x'},{...good,sourcePdfSha256:'c'.repeat(64)}, {...good,suggestion:{...good.suggestion,skillCode:'NOPE'}}, {...good,suggestion:{...good.suggestion,optionSpanIds:[['s1'],['s1']]}},{...good,suggestion:{...good.suggestion,correctOptionIndex:0}}]){
    assert.throws(()=>verifyBookSuggestion(packet,altered));
  }
});
