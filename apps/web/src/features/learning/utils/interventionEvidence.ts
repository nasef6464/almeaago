import type {InterventionEvidence} from '../api/intervention-client';

export function qualifyingAccuracy(e:InterventionEvidence|null|undefined,minimum:number):number|null{
 if(!e||!Number.isInteger(minimum)||minimum<1||!Number.isInteger(e.evidenceCount)||e.evidenceCount<minimum||
   !Number.isInteger(e.correct)||e.correct<0||e.correct>e.evidenceCount||
   typeof e.accuracy!=='number'||!Number.isFinite(e.accuracy)||e.accuracy<0||e.accuracy>100)return null;
 return e.accuracy;
}
/** Compare stored observations only, never infer mastery or causal impact. */
export function interventionEvidenceSummary(baseline:InterventionEvidence,outcome:InterventionEvidence|null|undefined,minimum:number){
 const before=qualifyingAccuracy(baseline,minimum),after=qualifyingAccuracy(outcome,minimum);
 return {before,after,delta:before!==null&&after!==null?after-before:null};
}
