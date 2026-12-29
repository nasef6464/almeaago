import assert from 'node:assert/strict';
import test from 'node:test';
import { applyBulkMainSkillToJson } from './questionImportBatchHelpers.ts';
const skills = [{ id: 'm', kind: 'main' }, { id: 'other', kind: 'main' }, { id: 's', kind: 'sub', parentSkillId: 'm' }, { id: 'secondary', kind: 'main' }];
const links = [{ skillId: 'm', relationType: 'main' }, { skillId: 's', relationType: 'sub' }, { skillId: 'secondary', relationType: 'secondary' }];
const draft = JSON.stringify([{ questionCode: 'X1', version: { skillLinks: links } }]);
test('bulk main skill keeps compatible sub and secondary links', () => {
  assert.deepEqual(JSON.parse(applyBulkMainSkillToJson(draft, 'm', skills)!), JSON.parse(draft));
});
test('bulk main skill refuses to detach incompatible subskills or use missing taxonomy', () => {
  assert.throws(() => applyBulkMainSkillToJson(draft, 'other', skills), /فرعية/);
  assert.throws(() => applyBulkMainSkillToJson(draft, 's', skills), /رئيسية/);
});

test('bulk selection does not create an incomplete main classification when active subskills are required', () => {
 const withoutSub = JSON.stringify([{ version: { skillLinks: [{ skillId: 'other', relationType: 'main' }] } }]);
 assert.throws(() => applyBulkMainSkillToJson(withoutSub, 'm', skills), /فرعية/);
});

test('archived child does not require a subskill; archived sub and invalid main parent are refused',()=>{
 const archived=[{id:'m',kind:'main',status:'active'},{id:'s',kind:'sub',parentSkillId:'m',status:'archived'}];
 const mainOnly=JSON.stringify([{version:{skillLinks:[]}}]);
 assert.deepEqual(JSON.parse(applyBulkMainSkillToJson(mainOnly,'m',archived)!)[0].version.skillLinks,[{skillId:'m',relationType:'main'}]);
 const withArchived=JSON.stringify([{version:{skillLinks:[{skillId:'s',relationType:'sub'}]}}]);
 assert.throws(()=>applyBulkMainSkillToJson(withArchived,'m',archived),/فرعية/);
 assert.throws(()=>applyBulkMainSkillToJson(mainOnly,'m',[{id:'m',kind:'main',parentSkillId:'x'}]),/رئيسية/);
});
