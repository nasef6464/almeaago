import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {routeSkills,catalogSkills,listRoutes,checkSkillBudgets,SKILL_BUDGETS} from './skill-router.mjs';
test('all 28 canonical skills are reachable',()=>{assert.equal(catalogSkills().length,28);});
test('question production selects only relevant skills',()=>{const r=routeSkills('questions');assert.deepEqual(r.primary.map(s=>s.skill),['almeaa-bilingual-item-authoring','almeaa-educational-content-review','almeaa-content-taxonomy-guard']);assert.equal(r.followup.length,0);});
test('graphics is separate and secondary skills are deduplicated',()=>{const r=routeSkills('questions',['graphics','graphics']);assert.deepEqual(r.followup.map(s=>s.skill),['almeaa-educational-visual-design']);});
test('unknown route fails instead of loading every skill',()=>{assert.throws(()=>routeSkills('unknown'));assert.throws(()=>routeSkills('ui',['unknown']));assert.throws(()=>routeSkills('constructor'));});
test('security route retains privacy and authorization',()=>{const r=routeSkills('security');assert.ok(r.primary.some(s=>s.skill==='almeaa-rbac-audit'));assert.ok(r.primary.some(s=>s.skill==='almeaa-accessibility-privacy'));});
test('every primary route stays small',()=>{for(const route of listRoutes()){assert.ok(routeSkills(route).primary.length<=SKILL_BUDGETS.routePrimaryMaxSkills);}});
test('all tracked skills stay within progressive disclosure budgets and handbook covers 28/28',()=>{
  const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
  const tracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8',cwd:root}).split('\0').filter(Boolean);
  const res=checkSkillBudgets(root,tracked);
  assert.equal(res.skillCount,28);
  assert.equal(res.handbookCovered,28);
  assert.deepEqual(res.issues,[]);
});
