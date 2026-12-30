import test from 'node:test';
import assert from 'node:assert/strict';
import { findImportVisualMatches, itemReviewKey, type EditableImportItem } from './questionImportItemReview.ts';

test('visual review chooses nearest candidate, ignores self and invalid or absent hashes', () => {
  const item = (questionCode:string, dhash?:string): EditableImportItem => ({questionCode,version:{sourceMeta:{dhash}}});
  const review = findImportVisualMatches([
    item('Q1','0000000000000000'), item('Q2','0000000000000001'),
    item('Q3','0000000000000000'), item('Q4'), item('Q5','invalid'),
  ], [
    {questionId:'self',questionCode:'Q1',dhash:'0000000000000000'},
    {questionId:'other',questionCode:'Q7',dhash:'0000000000000003'},
    {questionId:'wrong',questionCode:'Q8',dhash:'bad'},
  ]);
  assert.deepEqual(review[0],{batchMatch:{idx:2,dist:0,tier:'exact_visual'},bankMatch:{questionCode:'Q7',dist:2,tier:'near_duplicate'}});
  assert.deepEqual(review[3],{batchMatch:null,bankMatch:null});
  assert.deepEqual(review[4],{batchMatch:null,bankMatch:null});
});

test('review flag key changes for answer, skills and text without mutating the question', () => {
  const item: EditableImportItem = {questionCode:'Q1',version:{correctOptionIndex:0,explanation:'أ',skillLinks:[{skillId:'s1',relationType:'main'}]}};
  const original = JSON.stringify(item);
  assert.equal(itemReviewKey(item),itemReviewKey(JSON.parse(original)));
  assert.notEqual(itemReviewKey(item),itemReviewKey({...item,version:{...item.version,correctOptionIndex:1}}));
  assert.notEqual(itemReviewKey(item),itemReviewKey({...item,version:{...item.version,explanation:'ب'}}));
  assert.notEqual(itemReviewKey(item),itemReviewKey({...item,version:{...item.version,skillLinks:[{skillId:'s2',relationType:'main'}]}}));
  assert.equal(JSON.stringify(item),original);
});

test('current canonical review readiness also binds full authored source, effective presentation and scope',()=>{
  const item: EditableImportItem={questionCode:'Q1',version:{type:'mcq',text:'نص',options:[{text:'أ'},{text:'ب'}],correctOptionIndex:0}};
  const presentation={mathDirection:'rtl' as const, optionLabelStyle:'arabic' as const};
  const base=itemReviewKey(item,presentation,['path-1','subject-1']);
  assert.notEqual(base,itemReviewKey({...item,version:{...item.version,text:'تعديل النص'}},presentation,['path-1','subject-1']));
  assert.notEqual(base,itemReviewKey({...item,version:{...item.version,options:[{text:'تعديل الخيار'},{text:'ب'}]}},presentation,['path-1','subject-1']));
  assert.notEqual(base,itemReviewKey(item,{...presentation,mathDirection:'ltr'},['path-1','subject-1']));
  assert.notEqual(base,itemReviewKey(item,presentation,['path-2','subject-1']));
});
