import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeSkills,catalogSkills} from './skill-router.mjs';
test('all 29 canonical skills are reachable',()=>{assert.equal(catalogSkills().length,29);});
test('question production selects only relevant skills',()=>{const r=routeSkills('questions');assert.deepEqual(r.primary.map(s=>s.skill),['almeaa-bilingual-item-authoring','almeaa-educational-content-review','almeaa-content-taxonomy-guard']);assert.equal(r.followup.length,0);});
test('graphics is separate and secondary skills are deduplicated',()=>{const r=routeSkills('questions',['graphics','graphics']);assert.deepEqual(r.followup.map(s=>s.skill),['almeaa-educational-visual-design']);});
test('unknown route fails instead of loading every skill',()=>{assert.throws(()=>routeSkills('unknown'));assert.throws(()=>routeSkills('ui',['unknown']));assert.throws(()=>routeSkills('constructor'));});
test('security route retains privacy and authorization',()=>{const r=routeSkills('security');assert.ok(r.primary.some(s=>s.skill==='almeaa-rbac-audit'));assert.ok(r.primary.some(s=>s.skill==='almeaa-accessibility-privacy'));});
test('every primary route stays small',()=>{for(const route of ['resume','workshop','code','bug','architecture','api','database','ui','accessibility','security','performance','payment','school','learning','ai','questions','arabic','lesson','graphics','review','ci','release','operations','tooling']){assert.ok(routeSkills(route).primary.length<=3);}});
test('shared work is discoverable on resume and routed only once',()=>{
  const skill='almeaa-team-workshop';
  assert.deepEqual(routeSkills('workshop').primary.map(s=>s.skill),[skill]);
  const handoff=routeSkills('resume',['workshop']);
  assert.ok(handoff.primary.some(s=>s.skill===skill));
  assert.equal(handoff.followup.length,0);
});
