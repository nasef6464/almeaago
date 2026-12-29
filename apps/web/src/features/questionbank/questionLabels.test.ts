import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizeQuestionDifficulty,questionDifficultyLabel} from './questionLabels.ts';
test('old and new difficulty casing maps to the same label without inventing unknown values',()=>{
 for(const [value, normalized,label] of [['Easy','easy','سهل'],['easy','easy','سهل'],[' HARD ','hard','صعب'],['Medium','medium','متوسط'],['legacy','','غير محدد'],['','','غير محدد']]){
  assert.equal(normalizeQuestionDifficulty(value),normalized);
  assert.equal(questionDifficultyLabel(value),label);
 }
});
