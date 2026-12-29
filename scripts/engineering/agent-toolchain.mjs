// Local, read-only engineering inventory and tracked-source dependency hints.
// No package installs, network calls, production access, or source modifications.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, existsSync, lstatSync } from 'node:fs';
import { posix } from 'node:path';
const git = (...args) => execFileSync('git', args, {encoding:'utf8',maxBuffer:32*1024*1024}).trim();
const root=git('rev-parse','--show-toplevel'); process.chdir(root);
const tracked=git('ls-files','-z').split('\0').filter(Boolean);
const safe=p=>!/(^|\/)(\.env[^/]*|secrets?|fixtures?|testdata|node_modules|vendor|dist|coverage|private|uploads)(\/|$)/i.test(p) && !/\.(pem|key|p12|sql|jsonl|csv)$/i.test(p);
const regular=p=>p.split('/').every((_,i,a)=>{const part=a.slice(0,i+1).join('/');return existsSync(part)&&!lstatSync(part).isSymbolicLink();})&&lstatSync(p).isFile();
const skills=tracked.filter(p=>/^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(p));
const mode=process.argv[2]||'doctor';
if(mode==='doctor'){
 const required=['AGENTS.md','docs/engineering/AGENT_ENGINEERING_HANDBOOK.md','docs/ALMEAA_ENGINEERING_PILLARS_MASTER.md'];
 const issues=required.filter(p=>!regular(p)).map(p=>'missing '+p);
 const names=new Set();
 if(!skills.length)issues.push('no tracked skills');
 for(const p of skills){if(!regular(p)){issues.push('missing or unsafe skill '+p);continue;}const s=readFileSync(p,'utf8');const front=s.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1]||'';const n=front.match(/^name:[ \t]*([^\r\n]+)$/m)?.[1]?.trim();if(!n||n!==p.split('/')[2]||names.has(n)||!/^description:[ \t]*\S/m.test(front))issues.push('invalid skill metadata '+p);names.add(n);}
 console.log(JSON.stringify({head:git('rev-parse','HEAD'),skills:skills.length,issues,externalTools:'UNKNOWN — verify in installed harness; no automatic installation'},null,2));process.exitCode=issues.length?1:0;
}else if(mode==='resume'){
 // Read only bounded metadata and the latest checkpoint entry, not historical logs.
 const checkpoint='docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md';
 const plan='docs/migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md';
 const latest=regular(checkpoint)?readFileSync(checkpoint,'utf8').replace(/\r\n/g,'\n').split(/^## /m)[1]||'':'';
 const status=git('status','--porcelain=v1','--untracked-files=no').split('\n').filter(Boolean);
 const head=git('rev-parse','HEAD');
 const base=process.argv[3];
 let changes=null,baseSha=null,baseRelationship='not-supplied';
 if(base){
  if(!/^[a-f0-9]{7,40}$/i.test(base)){console.error('Base must be a commit SHA');process.exit(2);}
  try{baseSha=git('rev-parse','--verify','--quiet',base+'^{commit}');}
  catch{baseRelationship='unavailable';}
  if(baseSha){
   if(baseSha===head)baseRelationship='same';
   else if(spawnSync('git',['merge-base','--is-ancestor',baseSha,head],{stdio:'ignore'}).status===0)baseRelationship='ancestor';
   else baseRelationship='not-proven-ancestor';
  }
  if(baseRelationship==='same'||baseRelationship==='ancestor'){
   changes=git('diff','--name-only',baseSha,head,'--').split('\n').filter(Boolean);
  }else{
   process.exitCode=1;
  }
 }
 console.log(JSON.stringify({head,baseSha,baseRelationship,branch:git('rev-parse','--abbrev-ref','HEAD'),dirty:status.length>0,trackedChanges:status.slice(0,40),trackedChangeCount:status.length,checkpoint,plan,latestCheckpoint:latest.slice(0,2400),checkpointTruncated:latest.length>2400,changedSinceBase:changes===null?null:changes.slice(0,80),changedSinceBaseCount:changes?.length??null,skillNames:skills.map(p=>p.split('/')[2]),note:changes===null&&base?'Cannot prove the supplied base is part of HEAD history (missing, divergent or shallow). Reconcile the checkpoint and live PRs before continuing; no assumed diff.':'Resume hint only. Check live PRs and ownership; verify relevant plan, source, contracts and mandatory gates. No untracked contents read; inspect untracked work separately.'},null,2));
}else if(mode==='impact'){
 const base=process.argv[3];
 if(!base||!/^[a-f0-9]{7,40}$/i.test(base)){console.error('Usage: impact <base-commit-sha>');process.exit(2);}
 const resolved=git('rev-parse','--verify',base+'^{commit}');
 const head=git('rev-parse','HEAD');
 const diff=git('diff','--name-status','--no-renames',resolved,head,'--').split('\n').filter(Boolean);
 const working=git('status','--porcelain=v1','--untracked-files=no').split('\n').filter(Boolean);
 const files=diff.map(line=>line.split('\t').slice(1).join('\t'));
 const areas=new Set();
 for(const p of files){
  if(/^(cmd\/|internal\/|go\.(mod|sum)$)/.test(p))areas.add('Go backend and affected API/domain contracts');
  if(/^apps\/web\//.test(p))areas.add('React/TypeScript and affected user journeys');
  if(/^(db\/|migrations\/|sqlc\.yaml$)/.test(p))areas.add('PostgreSQL migrations, data integrity and rollback');
  if(/(^|\/)(auth|rbac|identity|permissions?|payments?|commerce|assessment|mastery)(\/|[._-])/i.test(p))areas.add('High-risk authorization, financial or educational contracts');
  if(/^(docs\/|\.agents\/|scripts\/engineering\/|AGENTS\.md$|\.github\/)/.test(p))areas.add('Engineering governance/tooling and CI');
 }
 console.log(JSON.stringify({base:resolved,head,changedCount:diff.length,changes:diff.slice(0,100),deletions:diff.filter(x=>x.startsWith('D\t')).slice(0,100),workingChanges:working.slice(0,40),areas:[...areas],note:'Committed diff hints only; working changes and untracked files require separate inspection. Verify callers, dynamic routes, generated code and tests. Deletions and scope expansion require evidence; this report never authorizes a change.'},null,2));
}else if(mode==='map'){
 const paths=tracked.filter(p=>safe(p)&&/\.(go|tsx?|jsx?|mjs)$/.test(p)&&regular(p));
 const lookup=new Set(paths), edges=[], unresolved=[];
 const goMod=regular('go.mod')?readFileSync('go.mod','utf8').match(/^module\s+(\S+)/m)?.[1]:null;
 const goDirs=new Set(paths.filter(p=>p.endsWith('.go')).map(p=>posix.dirname(p)));
 for(const p of paths){const s=readFileSync(p,'utf8');
 if(p.endsWith('.go')&&goMod){for(const m of s.matchAll(/"([^"\r\n]+)"/g)){if(!m[1].startsWith(goMod+'/'))continue;const dir=m[1].slice(goMod.length+1);if(goDirs.has(dir))edges.push({from:p,to:dir,kind:'go-package-hint'});}}
 else {for(const m of s.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*)['"]((?:\.\.?\/)[^'"]+)['"]/g)){const base=posix.normalize(posix.join(posix.dirname(p),m[1]));const target=[base,...['.ts','.tsx','.js','.jsx','.mjs'].map(x=>base+x),...['ts','tsx','js','jsx'].map(x=>base+'/index.'+x)].find(x=>lookup.has(x));if(target)edges.push({from:p,to:target,kind:'relative-import-hint'});else unresolved.push({from:p,specifier:m[1]});}}
 }
 console.log(JSON.stringify({head:git('rev-parse','HEAD'),dirty:Boolean(git('status','--porcelain')),kind:'heuristic dependency hints, not Graphify or full semantic graph',nodes:paths,edges,unresolved},null,2));
}else if(['docs-check','ledgers','budget','maturity'].includes(mode)){
 const gov=await import('./docs-governance.mjs');
 const out=mode==='docs-check'?gov.checkDocsAndLinks(root,tracked)
  :mode==='ledgers'?gov.checkLedgers(root,tracked)
  :mode==='budget'?gov.checkProgressiveDisclosure(root,tracked)
  :gov.computeMaturity(root,tracked);
 console.log(JSON.stringify({head:git('rev-parse','HEAD'),...out},null,2));
 if(mode==='maturity'){
  if(out.governanceStatus!=='VERIFIED_STATIC_GATES_PASS')process.exitCode=1;
 }else if(out.issues.length){process.exitCode=1;}
}else{console.error('Usage: node scripts/engineering/agent-toolchain.mjs doctor|resume [base-sha]|impact <base-sha>|map|docs-check|ledgers|budget|maturity');process.exitCode=2;}
