import test from 'node:test';
import assert from 'node:assert/strict';
import {interventionEvidenceSummary} from './interventionEvidence.ts';
const before={evidenceCount:4,correct:1,accuracy:25};
const after={evidenceCount:4,correct:3,accuracy:75};
test('intervention descriptive delta requires two qualifying stored windows, including after reload',()=>{
 assert.deepEqual(interventionEvidenceSummary(before,after,3),{before:25,after:75,delta:50});
 assert.deepEqual(interventionEvidenceSummary({...before,evidenceCount:1,correct:0,accuracy:0},after,3),{before:null,after:75,delta:null});
 assert.deepEqual(interventionEvidenceSummary(before,{...after,evidenceCount:1,correct:0,accuracy:0},3),{before:25,after:null,delta:null});
 assert.deepEqual(interventionEvidenceSummary(before,undefined,3),{before:25,after:null,delta:null});
 assert.equal(interventionEvidenceSummary(before,{...after,accuracy:Infinity},3).delta,null);
 assert.equal(interventionEvidenceSummary({...before,correct:9},after,3).delta,null);
 assert.equal(interventionEvidenceSummary(before,{...after,accuracy:0,correct:0},3).delta,-25);
});
