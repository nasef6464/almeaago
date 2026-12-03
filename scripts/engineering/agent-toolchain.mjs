// Local, read-only engineering inventory and tracked-source dependency hints.
// No package installs, network calls, production access, or source modifications.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, lstatSync } from 'node:fs';
import { posix } from 'node:path';
const git = (...args) => execFileSync('git', args, {encoding:'utf8',maxBuffer:32*1024*1024}).trim();
const root=git('rev-parse','--show-toplevel'); process.chdir(root);
const tracked=git('ls-files','-z').split('\0').filter(Boolean);
const safe=p=>!/(^|\/)(\.env[^/]*|secrets?|fixtures?|testdata|node_modules|vendor|dist|coverage|private|uploads)(\/|$)/i.test(p) && !/\.(pem|key|p12|sql|jsonl|csv)$/i.test(p);
const regular=p=>existsSync(p)&&lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink();
const skills=tracked.filter(p=>/^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(p));
const mode=process.argv[2]||'doctor';
if(mode==='doctor'){
 const required=['AGENTS.md','docs/engineering/AGENT_ENGINEERING_HANDBOOK.md','docs/ALMEAA_ENGINEERING_PILLARS_MASTER.md'];
 const issues=required.filter(p=>!regular(p)).map(p=>'missing '+p);
 const names=new Set();
 if(!skills.length)issues.push('no tracked skills');
 for(const p of skills){if(!regular(p)){issues.push('missing or unsafe skill '+p);continue;}const s=readFileSync(p,'utf8');const front=s.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1]||'';const n=front.match(/^name:[ \t]*([^\r\n]+)$/m)?.[1]?.trim();if(!n||n!==p.split('/')[2]||names.has(n)||!/^description:[ \t]*\S/m.test(front))issues.push('invalid skill metadata '+p);names.add(n);}
 console.log(JSON.stringify({head:git('rev-parse','HEAD'),skills:skills.length,issues,externalTools:'UNKNOWN — verify in installed harness; no automatic installation'},null,2));process.exitCode=issues.length?1:0;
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
}else{console.error('Usage: node scripts/engineering/agent-toolchain.mjs doctor|map');process.exitCode=2;}
