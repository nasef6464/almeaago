import assert from 'node:assert/strict';
import test from 'node:test';
import { writeSavedImportDraft, type SavedImportDraft } from './questionImportDraftStorage.ts';
import { parseImportItems } from './questionImportBatchHelpers.ts';

test('oversized import lists are not rendered or silently clipped by preview',()=>{
  const oversized=Array.from({length:101},(_,i)=>({questionCode:'SYNTH-'+i,version:{}}));
  assert.deepEqual(parseImportItems(JSON.stringify(oversized)),[]);
  assert.equal(parseImportItems(JSON.stringify(oversized.slice(0,100))).length,100);
});

test('malformed null and scalar entries cannot become editable preview rows',()=>{
  for(const invalid of ['[null]','[42]','["text"]','[{"questionCode":{"not":"text"},"version":{}}]']){
    assert.deepEqual(parseImportItems(invalid),[]);
  }
  assert.deepEqual(parseImportItems('[{"questionCode":"SYNTH","version":{}}]'),[{questionCode:'SYNTH',version:{}}]);
});

test('invalid nested display values cannot crash the expanded row',()=>{
  for (const version of [
    { difficulty: {} }, { imageAssetId: {} }, { aiContext: { optionTexts: [{}] } },
    { sourceMeta: { sourceItemId: {} } }, { sourceMeta: { cropRect: {x:{}} } },
    { sourceMeta: { learnerPresentation: { optionLabels: [12] } } },
    { skillLinks: [{skillId:{}}] },
  ]) assert.deepEqual(parseImportItems(JSON.stringify([{questionCode:'SYNTH',version}])),[]);
});

test('manual paste respects the same UTF-8 five MiB input limit as files',()=>{
  // Arabic text is two bytes per code unit, so this is smaller in JS
  // characters but just larger than the file import byte limit.
  const text=JSON.stringify([{questionCode:'SYNTH',version:{explanation:'س'.repeat(2621440)}}]);
  assert.ok(text.length < 5*1024*1024);
  assert.deepEqual(parseImportItems(text),[]);
});

test('deep nested draft data is rejected before serialization without treating strings as containers',()=>{
  const nested='['.repeat(70)+'0'+']'.repeat(70);
  assert.deepEqual(parseImportItems('[{"questionCode":"SYNTH","version":{"aiContext":{"unknown":'+nested+'}}}]'),[]);
  const text=JSON.stringify([{questionCode:'SYNTH',version:{explanation:'\\\"'+ '['.repeat(100)+'}'}}]);
  assert.equal(parseImportItems(text).length,1);
});

test('nullable optional text slots remain intact for legacy drafts',()=>{
  const item={questionCode:'SYNTH',version:{sourceMeta:{learnerPresentation:{optionLabels:[null,'ب']}},aiContext:{optionTexts:['أ',null]}}};
  assert.deepEqual(parseImportItems(JSON.stringify([item])),[item]);
});


test('oversized manual paste never replaces the last locally saved draft',()=>{
  let writes=0, stored='';
  const storage={getItem:()=>stored,setItem:(_key:string,value:string)=>{writes++;stored=value;},removeItem:()=>{stored='';}};
  const draft:SavedImportDraft={docCode:'DOC',batchId:'SYNTH',pdfPage:1,printedPage:1,startQuestionNum:1,skillId:'',defaultDifficulty:'medium',defaultCorrectIndex:'',text:'[{"questionCode":"SYNTH"}]',archivedSources:[]};
  assert.equal(writeSavedImportDraft('draft',draft,storage),true);
  const previous=stored;
  assert.equal(writeSavedImportDraft('draft',{...draft,text:'س'.repeat(2621441)},storage),false);
  assert.equal(writes,1);assert.equal(stored,previous);
});
