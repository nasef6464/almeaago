import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SkillProgress } from '../../api/learning-client';
import { evidenceBand } from './smartPathEvidence.ts';
const now=Date.parse('2026-12-29T00:00:00Z');
const base:SkillProgress={pathId:'p',subjectId:'s',skillId:'k',mastery:1,status:'weak',attempts:1,evidenceCount:3,lastEvidenceAt:new Date(now-86_400_000).toISOString(),recommendedAction:''};
test('observed historical evidence cannot invent readiness or label missing evidence weak',()=>{
 assert.equal(evidenceBand({...base,evidenceCount:0},now),'unmeasured');
 assert.equal(evidenceBand({...base,evidenceCount:1},now),'insufficient');
 assert.equal(evidenceBand({...base,lastEvidenceAt:'bad'},now),'stale');
 assert.equal(evidenceBand({...base,lastEvidenceAt:new Date(now-61*86_400_000).toISOString(),mastery:100,status:'mastered'},now),'stale');
 assert.equal(evidenceBand(base,now),'support');
 assert.equal(evidenceBand({...base,status:'average',mastery:65},now),'developing');
 assert.equal(evidenceBand({...base,status:'good',mastery:80},now),'strong');
});
