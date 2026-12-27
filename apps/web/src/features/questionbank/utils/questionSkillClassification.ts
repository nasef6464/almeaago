import type { QuestionSkillLink } from '../api/questionbank-client';

export interface SkillClassificationItem {id:string; subjectId:string; kind:string; parentSkillId?:string}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** JSON uses the same explicit skillLinks contract as ordinary question versions. */
export function parseExplicitSkillLinks(value:unknown):QuestionSkillLink[]|null {
  if(!Array.isArray(value)||!value.length||value.length>100)return null;
  const links:QuestionSkillLink[]=[];
  const seen=new Set<string>();
  for(const raw of value){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
    const {skillId,relationType}=raw as Record<string,unknown>;
    if(Object.keys(raw).some(key=>key!=='skillId'&&key!=='relationType')||typeof skillId!=='string'||!uuid.test(skillId)||(relationType!=='main'&&relationType!=='sub'&&relationType!=='secondary'))return null;
    const id=skillId.toLowerCase();
    if(seen.has(id))return null;
    seen.add(id);links.push({skillId:id,relationType});
  }
  return links.filter(link=>link.relationType==='main').length===1?links:null;
}
export function replacePrimarySkillLinks(current:readonly QuestionSkillLink[],requested:readonly QuestionSkillLink[]):QuestionSkillLink[]{
  const ids=new Set(requested.map(link=>link.skillId));
  return [...requested,...current.filter(link=>link.relationType==='secondary'&&!ids.has(link.skillId))];
}
export function sameQuestionSkillLinks(a:readonly QuestionSkillLink[],b:readonly QuestionSkillLink[]):boolean {
  const keys=(links:readonly QuestionSkillLink[])=>links.map(link=>link.relationType+':'+link.skillId).sort();
  return JSON.stringify(keys(a))===JSON.stringify(keys(b));
}
/** Same-subject hierarchy mirrors the backend, which rechecks in its write transaction. */
export function validQuestionSkillLinks(subjectId:string,links:readonly QuestionSkillLink[],skills:readonly SkillClassificationItem[]):boolean {
  const mains=links.filter(link=>link.relationType==='main');
  if(mains.length!==1||new Set(links.map(link=>link.skillId)).size!==links.length)return false;
  const scoped=skills.filter(skill=>skill.subjectId===subjectId);
  const main=scoped.find(skill=>skill.id===mains[0].skillId&&skill.kind==='main');
  if(!main)return false;
  const subskills=scoped.filter(skill=>skill.kind==='sub'&&skill.parentSkillId===main.id);
  if(subskills.length&&!links.some(link=>link.relationType==='sub'))return false;
  return links.every(link=>link.relationType==='main'||(link.relationType==='sub'?subskills:scoped).some(skill=>skill.id===link.skillId));
}
