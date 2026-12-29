import test from 'node:test';
import assert from 'node:assert/strict';
import { addDirectorPageQuestions, directorBankSurface, directorFilterKey, EMPTY_DIRECTOR_FILTER, toggleDirectorSkill, usesAdvancedPicker } from './directorPickerLogic.ts';

test('bank surface follows assessment type, and section scopes never share filter keys', () => {
  assert.equal(directorBankSurface('normal'), 'tests');
  assert.equal(directorBankSurface('practice'), 'training');
  assert.equal(directorBankSurface('mock'), 'mocks');
  assert.notEqual(directorFilterKey('p','s','sec-1','mocks'),directorFilterKey('p','s','sec-2','mocks'));
  assert.notEqual(directorFilterKey('p','s','sec-1','mocks'),directorFilterKey('p','other','sec-1','mocks'));
});
test('advanced canonical query is explicit, never bypasses disabled bank module', () => {
  assert.equal(usesAdvancedPicker(true,EMPTY_DIRECTOR_FILTER),false);
  const filter={...EMPTY_DIRECTOR_FILTER,collectionId:'bank',skillIds:['s1','s2']};
  assert.equal(usesAdvancedPicker(true,filter),true);
  assert.equal(usesAdvancedPicker(false,filter),false);
  assert.equal(usesAdvancedPicker(true,{...EMPTY_DIRECTOR_FILTER,difficulty:'hard'}),true);
});
test('multi-skills capped at 20, toggles preserve other selected IDs', () => {
  const ids=Array.from({length:20},(_,i)=>String(i));
  assert.deepEqual(toggleDirectorSkill(ids,'new'),ids);
  assert.equal(toggleDirectorSkill(ids,'1').length,19);
  assert.deepEqual(toggleDirectorSkill(['one'],'two'),['one','two']);
});
test('add page keeps prior selections and excludes questions in other mock sections', () => {
  assert.deepEqual(addDirectorPageQuestions(['old','same'],['same','other','new','next','extra'],['other'],2,500),['old','same','new','next']);
  assert.deepEqual(addDirectorPageQuestions(['old'],['one','two'],[],10,2),['old','one']);
});
