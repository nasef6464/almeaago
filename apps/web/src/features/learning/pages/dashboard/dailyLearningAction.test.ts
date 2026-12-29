import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SkillProgress } from '../../api/learning-client';
import { dailyLearningAction } from './dailyLearningAction.ts';
const now = Date.parse('2026-12-29T00:00:00Z');
const row: SkillProgress = { pathId:'p',subjectId:'s',skillId:'k',topicId:'t',mastery:10,status:'weak',attempts:3,evidenceCount:3,lastEvidenceAt:new Date(now).toISOString(),recommendedAction:'' };
test('daily suggestion uses only current scope and chooses linked observed support',()=>{
  assert.deepEqual(dailyLearningAction([row], 'p','s',now), {kind:'support',skill:row});
  assert.deepEqual(dailyLearningAction([{...row,pathId:'other'}], 'p','s',now), {kind:'measure',subjectId:'s'});
  assert.deepEqual(dailyLearningAction([{...row,subjectId:'other'}], 'p','s',now), {kind:'measure',subjectId:'s'});
});
test('missing, stale and insufficient evidence prompt measurement, not remediation',()=>{
  for (const item of [{...row,evidenceCount:0},{...row,evidenceCount:1},{...row,lastEvidenceAt:new Date(now-61*86400000).toISOString()}]) {
    assert.deepEqual(dailyLearningAction([item],'p','s',now), {kind:'measure',subjectId:'s'});
  }
  assert.deepEqual(dailyLearningAction([{...row,status:'good'}],'p','s',now), {kind:'review'});
});
