import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
const script=new URL('./agent-toolchain.mjs',import.meta.url);
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'almeaa-agent-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',args,{cwd:dir,stdio:'pipe'});
 const put=(p,s)=>{mkdirSync(join(dir,p,'..'),{recursive:true});writeFileSync(join(dir,p),s);};
 git('init','-q');
 for(const p of ['AGENTS.md','docs/engineering/AGENT_ENGINEERING_HANDBOOK.md','docs/ALMEAA_ENGINEERING_PILLARS_MASTER.md'])put(p,'# Test');
 put('.agents/skills/almeaa-test/SKILL.md','---\nname: almeaa-test\ndescription: Test fixture\n---\n');
 put('go.mod','module example.test/project\n');
 put('internal/a/a.go','package a\nimport "example.test/project/internal/b"\n');
 put('internal/b/b.go','package b\n');
 put('src/a.ts',"import {b} from './b';\n");
 put('src/b.ts','export const b=1;');
 put('fixtures/hidden.ts','export const hidden=1;');
 put('tool.mjs',readFileSync(script,'utf8'));
 git('add','--all');git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture');
 const run=(mode,...args)=>spawnSync(process.execPath,['tool.mjs',mode,...args],{cwd:dir,encoding:'utf8'});
 return {put,run,git};
}
test('doctor accepts valid tracked skill',t=>{const f=fixture(t);const r=f.run('doctor');assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).skills,1);});
test('doctor rejects missing frontmatter',t=>{const f=fixture(t);f.put('.agents/skills/almeaa-test/SKILL.md','name: almeaa-test\ndescription: fake');const r=f.run('doctor');assert.equal(r.status,1);assert.equal(JSON.parse(r.stdout).issues.length,1);});
test('map returns local Go and TS hints and excludes fixture paths',t=>{const f=fixture(t);const r=f.run('map');assert.equal(r.status,0,r.stderr);const v=JSON.parse(r.stdout);assert.ok(v.edges.some(e=>e.from==='internal/a/a.go'&&e.to==='internal/b'));assert.ok(v.edges.some(e=>e.from==='src/a.ts'&&e.to==='src/b.ts'));assert.ok(!v.nodes.includes('fixtures/hidden.ts'));assert.equal(v.dirty,false);});
test('invalid command fails',t=>{assert.equal(fixture(t).run('invalid').status,2);});

test('resume returns bounded checkpoint and actual head',t=>{const f=fixture(t);f.put('docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md','# Resume\n\n## Latest\n'+ 'x'.repeat(3000)+'\n## Old\nOLD_HISTORY');const r=f.run('resume');assert.equal(r.status,0,r.stderr);const v=JSON.parse(r.stdout);assert.equal(v.head,f.git('rev-parse','HEAD').toString().trim());assert.equal(v.checkpointTruncated,true);assert.ok(!v.latestCheckpoint.includes('OLD_HISTORY'));assert.ok(v.latestCheckpoint.length<=2400);});
test('impact reports committed changes and deletion',t=>{const f=fixture(t);const base=f.git('rev-parse','HEAD').toString().trim();f.git('rm','src/b.ts');f.put('internal/a/a.go','package a\n');f.git('add','--all');f.git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','change');const r=f.run('impact',base);assert.equal(r.status,0,r.stderr);const v=JSON.parse(r.stdout);assert.equal(v.changedCount,2);assert.ok(v.deletions.includes('D\tsrc/b.ts'));assert.ok(v.areas.some(a=>a.startsWith('Go backend')));});
test('impact rejects non-SHA input',t=>{assert.equal(fixture(t).run('impact','--help').status,2);});
test('docs-check, ledgers, budget, and maturity dispatch through CLI',t=>{
 const f=fixture(t);
 for(const name of ['agent-toolchain.mjs','docs-governance.mjs','skill-router.mjs','architecture-guard.mjs','domain-graph.mjs','architecture-baseline.json','go-imports/main.go']){
  f.put('scripts/engineering/'+name,readFileSync(new URL('./'+name,import.meta.url),'utf8'));
 }
 f.put('scripts/parity/pr-overlap-audit.mjs',readFileSync(new URL('../parity/pr-overlap-audit.mjs',import.meta.url),'utf8'));
 f.put('apps/web/package.json',JSON.stringify({name:'web'}));
 f.put('cmd/api/main.go','package main\nfunc main(){}\n');
 f.put('docs/engineering/AGENT_ENGINEERING_HANDBOOK.md','# Handbook\n| area | almeaa-test |\n');
 f.put('docs/engineering/ANTIGRAVITY_EXECUTION_STANDARD_AR.md','# Standard\nUses 28 skills.\n');
 f.put('docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md','# CP\n\n## 2026-12-20 (`be2a1600`)\n- ok\n');
 f.put('docs/migration/owner-handoff/2026-11-01/gap-register.json',JSON.stringify({schemaVersion:2,canonicalSnapshot20261220:{dateRiyadh:'2026-12-20',targetBaselineSha:'be2a1600749a4f4920db54054f5be097019f9434',items:[{id:'G1',status:'LOCAL_VERIFIED',ownedFiles:['AGENTS.md']}]}}));
 f.put('docs/migration/owner-handoff/2026-11-01/verification.json',JSON.stringify({schemaVersion:2,canonicalSnapshot20261220:{dateRiyadh:'2026-12-20',targetBaselineSha:'be2a1600749a4f4920db54054f5be097019f9434',checks:[{command:'test',result:'PASS'}]}}));
 f.put('docs/migration/owner-handoff/2026-11-01/role-workflows.json',JSON.stringify({schemaVersion:1,roles:[{id:'visitor',targetAnchors:['AGENTS.md']}]}));
 f.git('add','--all');f.git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','gov-fixture');
 const dir=f.git('rev-parse','--show-toplevel').toString().trim();
 for(const mode of ['docs-check','ledgers','budget']){
  const r=spawnSync(process.execPath,['scripts/engineering/agent-toolchain.mjs',mode],{cwd:dir,encoding:'utf8'});
  assert.equal(r.status,0,`${mode} stdout: ${r.stdout} stderr: ${r.stderr}`);
  const v=JSON.parse(r.stdout);
  assert.equal(typeof v.head,'string');
 }
 const mat=spawnSync(process.execPath,['scripts/engineering/agent-toolchain.mjs','maturity'],{cwd:dir,encoding:'utf8'});
 assert.equal(mat.status,1,`maturity stderr: ${mat.stderr}`);
 const mv=JSON.parse(mat.stdout);
 assert.equal(mv.kind,'OBJECTIVE_STATIC_MATURITY_NOT_RUNTIME_PARITY');
 assert.equal(mv.governanceStatus,'PARTIAL');
 assert.equal(mv.gates.docsLinks.status,'VERIFIED');
 assert.equal(mv.gates.ledgers.status,'VERIFIED');
 assert.equal(mv.gates.progressiveDisclosure.status,'VERIFIED');
 assert.equal(mv.gates.architectureGuard.status,'VERIFIED');
});

test('resume proves the checkpoint base is an ancestor before listing changes',t=>{
 const f=fixture(t);const base=f.git('rev-parse','HEAD').toString().trim();
 f.put('src/b.ts','export const b=2;');f.git('add','--all');
 f.git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','continued');
 const r=f.run('resume',base);const v=JSON.parse(r.stdout);
 assert.equal(r.status,0,r.stderr);assert.equal(v.baseRelationship,'ancestor');
 assert.equal(v.baseSha,base);assert.deepEqual(v.changedSinceBase,['src/b.ts']);
 const current=f.run('resume',v.head);assert.equal(current.status,0,current.stderr);
 assert.equal(JSON.parse(current.stdout).baseRelationship,'same');
});
test('resume refuses to treat divergent or missing base as a valid continuation',t=>{
 const f=fixture(t);const common=f.git('rev-parse','HEAD').toString().trim();
 f.git('switch','-qc','other');f.put('src/b.ts','export const b=2;');f.git('add','--all');f.git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','other');
 const sibling=f.git('rev-parse','HEAD').toString().trim();
 f.git('switch','-qc','continuation',common);f.put('src/b.ts','export const b=3;');f.git('add','--all');f.git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','continuation');
 for(const [base,relationship] of [[sibling,'not-proven-ancestor'],['f'.repeat(40),'unavailable']]){
  const r=f.run('resume',base);assert.equal(r.status,1,r.stderr);
  const v=JSON.parse(r.stdout);assert.equal(v.baseRelationship,relationship);
  assert.equal(v.changedSinceBase,null);assert.equal(v.changedSinceBaseCount,null);
 }
});
