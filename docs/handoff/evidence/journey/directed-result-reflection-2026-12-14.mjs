import fs from 'node:fs';
const setup = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json', 'utf8'));
const ui = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-supervisor-ui.json', 'utf8'));
const API = 'http://127.0.0.1:8080', PASS = 'Almeaa@2026';
const out = { steps: [] };
const step = (name, ok, detail = '') => { out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 500) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 300)}`); };
async function session(email) {
  const jar = new Map();
  const call = async (m, p, b, c) => {
    const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(c ? { 'X-CSRF-Token': c } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: b ? JSON.stringify(b) : undefined });
    for (const x of r.headers.getSetCookie?.() || []) { const [kv] = x.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    return { status: r.status, json: j, text: t.slice(0, 500) };
  };
  const lr = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  return { call, loginStatus: lr.status };
}
const exam = ui.assessment.id;
const S = {};
for (const k of ['director', 'supervisor', 'supervisorWhole', 'teacher', 'stuTarget', 'stuOther']) S[k] = await session(setup.emails[k]);
for (const k of Object.keys(S)) step(`login ${k}`, S[k].loginStatus === 200, S[k].loginStatus);

const summaries = {};
for (const k of ['director', 'supervisorWhole', 'supervisor']) {
  const r = await S[k].call('GET', `/api/v1/assessments/${exam}/result-summary`);
  summaries[k] = r.json?.summary;
  step(`${k} result-summary`, r.status === 200 && summaries[k]?.targetCount > 0, `${r.status} ${JSON.stringify(summaries[k])}`);
}
{
  // Setup teacher teaches class A for a different subject (audit F2), so the
  // subject-scoped summary must deny them; subject-matched teacher coverage
  // is in the Postgres integration test.
  const r = await S.teacher.call('GET', `/api/v1/assessments/${exam}/result-summary`);
  step('wrong-subject teacher denied summary', r.status === 404, r.status);
}
step('director sees at least supervisor scope',
  summaries.director.targetCount >= summaries.supervisor.targetCount,
  `director=${summaries.director.targetCount} supervisor=${summaries.supervisor.targetCount}`);
step('submitted never exceeds target',
  Object.values(summaries).every((s) => s.submittedCount <= s.targetCount),
  JSON.stringify(Object.values(summaries).map((s) => [s.submittedCount, s.targetCount])));

let r = await S.director.call('GET', `/api/v1/assessments/result-summaries?ids=${exam}`);
step('director batch summaries', r.status === 200 && r.json?.items?.length === 1 && r.json.items[0].targetCount === summaries.director.targetCount,
  `${r.status} ${JSON.stringify(r.json?.items)}`);

r = await S.stuTarget.call('GET', `/api/v1/assessments/${exam}/result-summary`);
step('student denied summary', r.status === 403, r.status);
r = await S.stuOther.call('GET', `/api/v1/assessments/result-summaries?ids=${exam}`);
step('other-school student denied batch', r.status === 403, r.status);

const listRes = await S.supervisor.call('GET', `/api/v1/assessments/${exam}/assignments?limit=5`);
const assignmentId = listRes.json?.items?.[0]?.id;
if (assignmentId) {
  r = await S.supervisor.call('GET', `/api/v1/assessment-assignments/${assignmentId}/results`);
  step('supervisor assignment results', r.status === 200 && r.json?.summary?.targetCount > 0, `${r.status} ${r.text}`);
} else {
  step('supervisor assignment results', false, 'no assignment id in ui fixture');
}
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-result-reflection-2026-12-14.json', JSON.stringify(out, null, 2));
const failed = out.steps.filter((s) => !s.ok).length;
console.log(`TOTAL ${out.steps.length - failed}/${out.steps.length}`);
process.exit(failed ? 1 : 0);
