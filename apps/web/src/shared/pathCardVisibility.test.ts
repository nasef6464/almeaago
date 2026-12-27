import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathCardVisible } from './pathCardVisibility.ts';

test('path marketing flags honor explicit values and preserve legacy defaults', () => {
  assert.equal(pathCardVisible(undefined, 'showSubjectCards'), true);
  assert.equal(pathCardVisible({settings:{showMockExamCard:false}}, 'showMockExamCard'), false);
  assert.equal(pathCardVisible({showMockExamCard:false,settings:{showMockExamCard:true}}, 'showMockExamCard'), false);
  assert.equal(pathCardVisible({showPackageCard:true,settings:{showPackageCard:false}}, 'showPackageCard'), true);
});
