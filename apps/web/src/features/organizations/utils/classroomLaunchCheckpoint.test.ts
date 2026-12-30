import test from 'node:test';
import assert from 'node:assert/strict';
import {classroomLaunchCheckpointKey,readClassroomLaunchCheckpoint,writeClassroomLaunchCheckpoint,clearClassroomLaunchCheckpoint} from './classroomLaunchCheckpoint.ts';

const values=new Map<string,string>();
const store={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value)},removeItem:(key:string)=>{values.delete(key)}};
test('classroom create recovery is per actor, school and exact assignment and contains no PIN',()=>{
 const key=classroomLaunchCheckpointKey('teacher-a','school-a','math');
 const other=classroomLaunchCheckpointKey('teacher-a','school-a','english');
 const otherActor=classroomLaunchCheckpointKey('teacher-b','school-a','math');
 assert.equal(readClassroomLaunchCheckpoint(store,key),null);
 writeClassroomLaunchCheckpoint(store,key,{kind:'uncertain'});
 assert.deepEqual(readClassroomLaunchCheckpoint(store,key),{kind:'uncertain'});
 assert.equal(readClassroomLaunchCheckpoint(store,other),null);
 assert.equal(readClassroomLaunchCheckpoint(store,otherActor),null);
 writeClassroomLaunchCheckpoint(store,key,{kind:'created',sessionId:'session-a'});
 assert.deepEqual(readClassroomLaunchCheckpoint(store,key),{kind:'created',sessionId:'session-a'});
 assert.deepEqual(Object.keys(JSON.parse(values.get(key)!)),['kind','sessionId']);
 clearClassroomLaunchCheckpoint(store,key);
 assert.equal(readClassroomLaunchCheckpoint(store,key),null);
});
test('unknown recovery state fails closed before create, not as a fresh request',()=>{
 const key='broken';
 values.set(key,'bad');
 assert.deepEqual(readClassroomLaunchCheckpoint(store,key),{kind:'uncertain'});
 const offline={getItem(){throw Error()},setItem(){throw Error()},removeItem(){throw Error()}};
 assert.deepEqual(readClassroomLaunchCheckpoint(offline,key),{kind:'uncertain'});
 assert.throws(()=>writeClassroomLaunchCheckpoint(offline,key,{kind:'uncertain'}),/تعذر حفظ/);
});
