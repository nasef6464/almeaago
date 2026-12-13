// Deterministic, offline skill routing. Does not read skill bodies or invoke agents.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const routes = Object.freeze({
  resume: ['agent-context-evaluation','engineering-method','team-workshop'],
  workshop: ['team-workshop'],
  code: ['code-craft','engineering-method','test-debug-refactor'],
  bug: ['test-debug-refactor','code-craft'],
  architecture: ['system-design','engineering-method','api-contract-validator'],
  api: ['api-contract-validator','code-craft','rbac-audit'],
  database: ['db-migrator','api-contract-validator','rbac-audit'],
  ui: ['parity-checker','rtl-browser-verifier','code-craft'],
  accessibility: ['accessibility-privacy','rtl-browser-verifier'],
  security: ['security-threat-model','rbac-audit','accessibility-privacy'],
  performance: ['performance-reliability','test-debug-refactor'],
  payment: ['commerce-tap-guard','rbac-audit','api-contract-validator'],
  school: ['school-director-validator','rbac-audit','learning-workflow-validator'],
  learning: ['learning-workflow-validator','institutional-education','content-taxonomy-guard'],
  ai: ['ai-tutor-guard','agent-context-evaluation','accessibility-privacy'],
  questions: ['bilingual-item-authoring','educational-content-review','content-taxonomy-guard'],
  arabic: ['arabic-normalizer','educational-content-review'],
  lesson: ['instructional-content-production','educational-content-review','institutional-education'],
  graphics: ['educational-visual-design','educational-content-review'],
  review: ['educational-content-review','institutional-education'],
  ci: ['ci-health-monitor','pr-controller'],
  release: ['release-orchestrator','pr-controller','ci-health-monitor'],
  operations: ['institutional-operations','performance-reliability'],
  tooling: ['agent-context-evaluation','security-threat-model'],
});
export function routeSkills(task, additional = []) {
  if (!Object.hasOwn(routes, task)) throw new Error('Unknown task; select an explicit route: '+Object.keys(routes).join(', '));
  for (const kind of additional) if (!Object.hasOwn(routes, kind)) throw new Error('Unknown additional route: '+kind);
  const primary = routes[task].map(x=>'almeaa-'+x);
  const followup = [...new Set(additional.flatMap(kind=>routes[kind].map(x=>'almeaa-'+x)))].filter(x=>!primary.includes(x));
  return {task, primary:primary.map(skill=>({skill,path:'.agents/skills/'+skill+'/SKILL.md'})), followup:followup.map(skill=>({skill,path:'.agents/skills/'+skill+'/SKILL.md'})), policy:'Load primary bodies only when applicable; load followup on the corresponding subtask. Mandatory repository rules and risk checks always apply. Routing is a hint, not permission to skip verification.'};
}
export function catalogSkills(){return [...new Set(Object.values(routes).flat().map(x=>'almeaa-'+x))].sort();}
function cli(){
  const args=process.argv.slice(2);
  if(args.length===1 && args[0]==='--list'){console.log(JSON.stringify(Object.keys(routes)));return;}
  if(args.length===1 && args[0]==='--check'){
    const tracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(p=>/^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(p)).map(p=>p.split('/')[2]).sort();
    const catalog=catalogSkills();
    const missing=catalog.filter(x=>!tracked.includes(x)),unrouted=tracked.filter(x=>!catalog.includes(x));
    console.log(JSON.stringify({tracked:tracked.length,routed:catalog.length,missing,unrouted},null,2));
    if(missing.length||unrouted.length)process.exitCode=1;
    return;
  }
  if(args.length===0||args.length>4)throw new Error('Usage: skill-router.mjs <task> [additional-route ...] | --list | --check');
  console.log(JSON.stringify(routeSkills(args[0],args.slice(1)),null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{cli();}catch(error){console.error(error.message);process.exitCode=2;}
}
