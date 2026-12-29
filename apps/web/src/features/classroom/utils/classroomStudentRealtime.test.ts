import {test} from 'node:test';
import assert from 'node:assert/strict';
import {studentNeedsRefresh} from './classroomStudentRealtime.ts';
test('other learners answering and joining never fan out student HTTP refreshes',()=>{
 const events=Array.from({length:100},(_,i)=>JSON.stringify({Type:'response.updated',Data:{ordinal:i%3}}));
 assert.equal(events.filter(event=>studentNeedsRefresh(event,'s1')).length,0);
 for(const type of ['participant.joined','presence.count','snapshot'])assert.equal(studentNeedsRefresh({type,data:{}},'s1'),false);
 assert.equal(studentNeedsRefresh({type:'hand.lowered',data:{studentId:'other'}},'s1'),false);
 assert.equal(studentNeedsRefresh({type:'hand.lowered',data:{studentId:'s1'}},'s1'),true);
 for(const type of ['question.published','question.revealed','batch.ended','session.ended','competition.updated','poll.opened','whiteboard.updated'])
   assert.equal(studentNeedsRefresh({type,data:{}},'s1'),true);
});

import {
  StudentRefreshScheduler, studentRefreshPaths, studentSafetyPaths, studentPollCount, isStudentStreamSnapshot,
} from './classroomStudentRealtime.ts';

test('learner events route to the exact endpoint, with board downloads only when displayed', () => {
  for (const type of ['question.published','question.revealed','batch.ended','session.ended','competition.updated']) {
    assert.deepEqual(studentRefreshPaths({type,data:{}},'s1',false), ['current']);
  }
  assert.equal(isStudentStreamSnapshot({Type:'snapshot',Data:{}}),true);
  assert.equal(isStudentStreamSnapshot({Type:'presence.count',Data:{}}),false);
  assert.deepEqual(studentRefreshPaths({type:'whiteboard.updated'},'s1',false), []);
  assert.deepEqual(studentRefreshPaths({type:'whiteboard.updated'},'s1',true), ['whiteboard']);
  assert.deepEqual(studentRefreshPaths({type:'poll.opened'},'s1',false), ['poll']);
  assert.deepEqual(studentRefreshPaths({type:'poll.closed'},'s1',false), ['poll']);
  assert.deepEqual(studentRefreshPaths({type:'poll.updated',data:{pollId:'p',totalVotes:100}},'s1',false), []);
  assert.deepEqual(studentPollCount({Type:'poll.updated',Data:{pollId:'p',totalVotes:100}}), {pollId:'p',totalVotes:100});
  assert.equal(studentPollCount({Type:'poll.updated',Data:{pollId:'p',totalVotes:-1}}),null);
  assert.deepEqual(studentRefreshPaths({type:'hand.lowered',data:{studentId:'s1'}},'s1',false), ['hands']);
  assert.deepEqual(studentRefreshPaths({type:'hand.lowered',data:{studentId:'s2'}},'s1',false), []);
});

test('45-minute deterministic idle request budgets at 30 and 100 students, no hidden board transfer', () => {
  const ticks = 45 * 60 / 5;
  const model = (connected:boolean, students:number) => {
    const counts = {current:0,poll:0,hands:0,whiteboard:0};
    for (let tick=1;tick<=ticks;tick++) {
      for (const path of studentSafetyPaths(connected,tick,false)) counts[path]+=students;
    }
    return {...counts,total:Object.values(counts).reduce((a,b)=>a+b,0)};
  };
  assert.deepEqual(model(true,30),{current:2700,poll:660,hands:660,whiteboard:0,total:4020});
  assert.deepEqual(model(true,100),{current:9000,poll:2200,hands:2200,whiteboard:0,total:13400});
  assert.deepEqual(model(false,30),{current:16200,poll:2700,hands:2700,whiteboard:0,total:21600});
  assert.deepEqual(model(false,100),{current:54000,poll:9000,hands:9000,whiteboard:0,total:72000});
  assert.deepEqual(studentSafetyPaths(true,6,false),['current']);
  assert.deepEqual(studentSafetyPaths(true,24,true),['current','poll','hands','whiteboard']);
});

test('100 response/vote events schedule no learner GET, question burst coalesces to current only', async () => {
  const timers = new Map<number,()=>void>();
  let next=0;
  const calls:string[]=[];
  const scheduler = new StudentRefreshScheduler(path => { calls.push(path); }, {
    setTimeout: handler => { timers.set(++next,handler);return next; },
    clearTimeout: handle => { timers.delete(handle as number); },
  });
  for(let i=0;i<100;i++){
    scheduler.schedule(studentRefreshPaths({type:'response.updated'},'s1',false));
    scheduler.schedule(studentRefreshPaths({type:'poll.updated',data:{pollId:'p',totalVotes:i}},'s1',false));
  }
  assert.equal(timers.size,0);
  for(let i=0;i<20;i++)scheduler.schedule(studentRefreshPaths({type:'question.published'},'s1',false));
  assert.equal(timers.size,1);
  for(const [key,fn] of [...timers]) { timers.delete(key);fn(); }
  await Promise.resolve();
  assert.deepEqual(calls,['current']);
  scheduler.dispose();
});
