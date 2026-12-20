// Deterministic, offline skill routing and progressive-disclosure budget checks.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const routes = Object.freeze({
  resume: ['agent-context-evaluation','engineering-method'],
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

export const SKILL_BUDGETS = Object.freeze({
  skillMaxLines: 60,
  skillMaxBytes: 5120,
  ruleMaxLines: 40,
  ruleMaxBytes: 4096,
  routePrimaryMaxSkills: 3,
  routePrimaryMaxBytes: 12288,
});

export function listRoutes() {
  return Object.keys(routes);
}

export function routeSkills(task, additional = []) {
  if (!Object.hasOwn(routes, task)) throw new Error('Unknown task; select an explicit route: '+Object.keys(routes).join(', '));
  for (const kind of additional) if (!Object.hasOwn(routes, kind)) throw new Error('Unknown additional route: '+kind);
  const primary = routes[task].map(x=>'almeaa-'+x);
  const followup = [...new Set(additional.flatMap(kind=>routes[kind].map(x=>'almeaa-'+x)))].filter(x=>!primary.includes(x));
  return {task, primary:primary.map(skill=>({skill,path:'.agents/skills/'+skill+'/SKILL.md'})), followup:followup.map(skill=>({skill,path:'.agents/skills/'+skill+'/SKILL.md'})), policy:'Load primary bodies only when applicable; load followup on the corresponding subtask. Mandatory repository rules and risk checks always apply. Routing is a hint, not permission to skip verification.'};
}

export function catalogSkills(){return [...new Set(Object.values(routes).flat().map(x=>'almeaa-'+x))].sort();}

function countLines(buf) {
  const text = buf.toString('utf8').replace(/\r\n/g,'\n');
  if (!text.length) return 0;
  return (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n').length;
}

export function checkSkillBudgets(root, tracked) {
  const skillFiles = tracked.filter(p=>/^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(p)).sort();
  const ruleFiles = tracked.filter(p=>/^\.agents\/rules\/[^/]+\.md$/.test(p)).sort();
  const issues = [];
  const skillBytes = new Map();
  let maxSkillLines = 0, maxSkillBytes = 0, totalSkillBytes = 0, totalRuleBytes = 0;

  for (const rel of skillFiles) {
    const abs = join(root, rel);
    if (!existsSync(abs)) { issues.push('missing skill file '+rel); continue; }
    const buf = readFileSync(abs);
    const lines = countLines(buf);
    const name = rel.split('/')[2];
    skillBytes.set(name, buf.length);
    totalSkillBytes += buf.length;
    maxSkillLines = Math.max(maxSkillLines, lines);
    maxSkillBytes = Math.max(maxSkillBytes, buf.length);
    if (lines > SKILL_BUDGETS.skillMaxLines) issues.push(`${rel}: ${lines} lines exceeds cap ${SKILL_BUDGETS.skillMaxLines}`);
    if (buf.length > SKILL_BUDGETS.skillMaxBytes) issues.push(`${rel}: ${buf.length} bytes exceeds cap ${SKILL_BUDGETS.skillMaxBytes}`);
  }

  for (const rel of ruleFiles) {
    const abs = join(root, rel);
    if (!existsSync(abs)) { issues.push('missing rule file '+rel); continue; }
    const buf = readFileSync(abs);
    const lines = countLines(buf);
    totalRuleBytes += buf.length;
    if (lines > SKILL_BUDGETS.ruleMaxLines) issues.push(`${rel}: ${lines} lines exceeds cap ${SKILL_BUDGETS.ruleMaxLines}`);
    if (buf.length > SKILL_BUDGETS.ruleMaxBytes) issues.push(`${rel}: ${buf.length} bytes exceeds cap ${SKILL_BUDGETS.ruleMaxBytes}`);
  }

  let maxRoutePrimaryBytes = 0;
  for (const name of listRoutes()) {
    const r = routeSkills(name);
    if (r.primary.length > SKILL_BUDGETS.routePrimaryMaxSkills) {
      issues.push(`route ${name}: ${r.primary.length} primary skills exceeds cap ${SKILL_BUDGETS.routePrimaryMaxSkills}`);
    }
    const sum = r.primary.reduce((acc, s) => acc + (skillBytes.get(s.skill) || 0), 0);
    maxRoutePrimaryBytes = Math.max(maxRoutePrimaryBytes, sum);
    if (sum > SKILL_BUDGETS.routePrimaryMaxBytes) {
      issues.push(`route ${name}: ${sum} primary bytes exceeds cap ${SKILL_BUDGETS.routePrimaryMaxBytes}`);
    }
  }

  const handbookPath = join(root, 'docs/engineering/AGENT_ENGINEERING_HANDBOOK.md');
  const handbookMissing = [];
  if (existsSync(handbookPath)) {
    const text = readFileSync(handbookPath, 'utf8');
    for (const rel of skillFiles) {
      const full = rel.split('/')[2];
      const short = full.replace(/^almeaa-/, '');
      if (!text.includes(full) && !text.includes(short)) {
        handbookMissing.push(full);
        issues.push(`handbook omits skill ${full}`);
      }
    }
  } else {
    issues.push('missing docs/engineering/AGENT_ENGINEERING_HANDBOOK.md');
  }

  return {
    skillCount: skillFiles.length,
    ruleCount: ruleFiles.length,
    totalSkillBytes,
    totalRuleBytes,
    maxSkillLines,
    maxSkillBytes,
    maxRoutePrimaryBytes,
    handbookCovered: skillFiles.length - handbookMissing.length,
    handbookMissing,
    issues,
  };
}

function cli(){
  const args=process.argv.slice(2);
  if(args.length===1 && args[0]==='--list'){console.log(JSON.stringify(listRoutes()));return;}
  if(args.includes('--check') || args.includes('--budget')){
    const allowed = new Set(['--check','--budget']);
    if(args.some(a=>!allowed.has(a)))throw new Error('Usage: skill-router.mjs <task> [additional-route ...] | --list | --check [--budget]');
    const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
    const rawTracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8',cwd:root}).split('\0').filter(Boolean);
    const tracked=rawTracked.filter(p=>/^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(p)).map(p=>p.split('/')[2]).sort();
    const out={};
    let fail=false;
    if(args.includes('--check')){
      const catalog=catalogSkills();
      const missing=catalog.filter(x=>!tracked.includes(x)),unrouted=tracked.filter(x=>!catalog.includes(x));
      Object.assign(out,{tracked:tracked.length,routed:catalog.length,missing,unrouted});
      if(missing.length||unrouted.length)fail=true;
    }
    if(args.includes('--budget')){
      const budget=checkSkillBudgets(root,rawTracked);
      out.budget=budget;
      if(budget.issues.length)fail=true;
    }
    console.log(JSON.stringify(out,null,2));
    if(fail)process.exitCode=1;
    return;
  }
  if(args.length===0||args.length>4)throw new Error('Usage: skill-router.mjs <task> [additional-route ...] | --list | --check [--budget]');
  console.log(JSON.stringify(routeSkills(args[0],args.slice(1)),null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{cli();}catch(error){console.error(error.message);process.exitCode=2;}
}
