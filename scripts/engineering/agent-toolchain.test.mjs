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
