import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentStateToken, validUnchangedCurrent, refreshStudentClock } from './classroomStudentCurrent.ts';
import type { ClassroomStudentState } from '../api/classroom-types';

test('only the exact opaque prior token and a valid server clock may omit a student projection', () => {
  const token = 'a'.repeat(64);
  const reply = { unchanged:true as const, stateToken:token, serverNow:'2026-12-28T19:00:00Z' };
  assert.equal(currentStateToken(token),token);
  assert.equal(currentStateToken(''), '');
  assert.equal(currentStateToken('not a token'), '');
  assert.equal(validUnchangedCurrent(reply,token),true);
  assert.equal(validUnchangedCurrent(reply,'b'.repeat(64)),false);
  assert.equal(validUnchangedCurrent(reply,''),false);
  assert.equal(validUnchangedCurrent({...reply,serverNow:'bad'},token),false);
});

test('unchanged student response preserves own confirmed answer and never contaminates another or terminal session', () => {
  const state: ClassroomStudentState = {
    sessionId:'session-a',status:'live',publishedMode:'single',activeBatchId:'batch',activeQuestionOrdinal:0,
    questions:[{ordinal:0,questionId:'q',questionVersion:1,text:'q',imageAssetId:'',imageAlt:'',optionsEmbeddedInImage:false,
      options:[{index:0,text:'a',assetId:''},{index:1,text:'b',assetId:''}],difficulty:'',revealed:false,correctOptionIndex:null,
      explanation:'',selectedOptionIndex:1}],
    challenge:{sessionId:'session-a',activeBatchId:'batch',competitionEnabled:true,challengeDurationSeconds:60,
      timerStartedAt:'2026-12-28T19:00:00Z',timerEndsAt:'2026-12-28T19:01:00Z',expired:false,serverNow:'2026-12-28T19:00:01Z'},
    serverNow:'2026-12-28T19:00:01Z',
  };
  const clock='2026-12-28T19:00:25Z';
  const merged=refreshStudentClock(state,'session-a',clock);
  assert.equal(merged?.serverNow,clock);
  assert.equal(merged?.challenge?.serverNow,clock);
  assert.equal(merged?.challenge?.timerEndsAt,state.challenge?.timerEndsAt);
  assert.equal(merged?.questions,state.questions);
  assert.equal(merged?.questions[0].selectedOptionIndex,1);
  assert.equal(merged?.questions[0].revealed,false);
  assert.equal(refreshStudentClock(state,'session-b',clock),state);
  const terminal={...state,status:'ended' as const};
  assert.equal(refreshStudentClock(terminal,'session-a',clock),terminal);
  assert.equal(refreshStudentClock(null,'session-a',clock),null);
});
