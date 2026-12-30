// A per-tab recovery marker only, not an authorization or server idempotency
// mechanism. It contains no PIN, question content, or pupil information.
export type ClassroomLaunchCheckpoint = {kind:'uncertain'} | {kind:'created';sessionId:string};
type CheckpointStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export function classroomLaunchCheckpointKey(actorId:string,schoolId:string,assignmentId:string):string {
  return 'almeaa:classroom:launch-checkpoint:v1:'+JSON.stringify([actorId,schoolId,assignmentId]);
}
export function readClassroomLaunchCheckpoint(storage:CheckpointStorage,key:string):ClassroomLaunchCheckpoint|null {
  try{
    const raw=storage.getItem(key);
    if(raw===null)return null;
    const parsed=JSON.parse(raw) as ClassroomLaunchCheckpoint|null;
    if(parsed?.kind==='created'&&typeof parsed.sessionId==='string'&&parsed.sessionId.trim())return {kind:'created',sessionId:parsed.sessionId};
    // Corrupt data is not evidence that a create never happened.
    return {kind:'uncertain'};
  }catch{return {kind:'uncertain'};}
}
export function writeClassroomLaunchCheckpoint(storage:CheckpointStorage,key:string,value:ClassroomLaunchCheckpoint):void {
  try{storage.setItem(key,JSON.stringify(value));}
  catch{throw new Error('تعذر حفظ حالة إنشاء الحصة بأمان. افتح مساحة التكليف للتحقق.');}
}
export function clearClassroomLaunchCheckpoint(storage:CheckpointStorage,key:string):void {
  try{storage.removeItem(key);}catch{/* The explicit handoff can proceed; no automatic create follows. */}
}
